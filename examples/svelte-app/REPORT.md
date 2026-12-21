# Report: the reading list, checked by veriss-svelte and looked at in Chromium

Built 2026-11-30 from [INTENT.md](INTENT.md) by an agent acting as a new user: the app was written from
docs/guide/README.md, docs/guide/svelte.md, packages/svelte-adapter/README.md and docs/rule-catalog.md, not from the
adapter's source (the source was read only to fix the bugs listed under "veriss changes"). Svelte 5.57.2, Vite 8.4.0,
Chromium of Playwright 1.64.1 on macOS. Measurements: `pnpm run shoot` → `visual/out/measure.json`, `pnpm run summary`.

## Intent claims

Each claim checked on the built app at 320, 768 and 1280px (and 479/480, 639/640, 1023/1024 for the breakpoints).
All met.

| # | Claim | Result | Evidence |
|---|---|---|---|
| 1 | Title left, count badge right, one line at every width; badge never wraps or shrinks below its text | met | Title and badge share a centre line and the badge is right of the title at all 9 widths; the badge's clientWidth equals its scrollWidth (29 = 29px) everywhere. [default-320](screenshots/default-320.webp), [default-1280](screenshots/default-1280.webp) |
| 2 | Visible label "Title", input takes the rest, "Add" on one row from 480px; below 480px the button goes under, full width; input ≥ 160px | met | 480px: input 335.6px wide, Add on its row; 479px and 320px: Add under the input, as wide as the form (288px at 320). Narrowest input 246.6px (320px). [default-320](screenshots/default-320.webp), [default-768](screenshots/default-768.webp) |
| 3 | All / Unread / Read segmented: one row, equal widths, active one filled; keyboard focus visible | met | Same top for the three tabs, widths within 1.5px (borders), the pressed tab `rgb(31, 79, 209)` with white text. Focus by Tab: a 3px `#1a1a1a` outline outside the tab, drawn above its neighbours. [focus-320](screenshots/focus-320.webp), [focus-1280](screenshots/focus-1280.webp) |
| 4 | 1 column below 640, 2 from 640, 3 from 1024; gap 16px; content ≤ 1080px centred. Card: title ≤ 2 lines then ellipsis, author one line with ellipsis, chips wrap, toggle pinned to the bottom so buttons line up; a read card dimmed but AA | met | Columns 1 at 320/479/639, 2 at 640/768/1023, 3 at 1024/1280; gap `16px`; at 1280 `main` is x=100, 1080 wide. "Refactoring: Improving the Design of Existing Code, …" is 2 lines and clipped at 320px; the long author ellipsised; "interfaces" wraps to a second chip row at 320. Toggle tops equal within every row at every width. Read card: background `#f4f4f4`, title and author `#5c5c5c`: 6.08:1. [default-768](screenshots/default-768.webp), [default-320](screenshots/default-320.webp) |
| 5 | Empty state centred in place of the list at the first card's position; header/form/tabs do not move between empty and non-empty | met | Empty box top = first card top (241px at 320, 193px at 768 and 1280); tabs top 183/135px and input top 77/78px identical empty vs non-empty. Checked both with no books (`?state=empty`) and with the Read filter when nothing is read. [empty-320](screenshots/empty-320.webp), [read-empty-768](screenshots/read-empty-768.webp) |
| 6 | Nothing overflows horizontally at 320px; a long unbroken title does not push the card wider | met | `scrollWidth` = viewport in all 21 shots. With a URL title (`?state=long`) every card keeps the column width (288 / 360 / 338.66px) and the URL breaks inside its two lines. [long-320](screenshots/long-320.webp), [long-1280](screenshots/long-1280.webp) |
| 7 | List is ul/li, buttons are buttons, the badge's accessible name is "3 unread" | met | Accessibility tree (Playwright `ariaSnapshot`, `measure.json` → `semantics`): `status "3 unread"`, `list` › `listitem` › `article`, `button "Mark read"` ×3 / `"Mark unread"`, `group "Filter"` of 3 buttons with one `[pressed]`, `textbox "Title"`. |

Nothing had to change after the first browser pass: every claim held on the first build veriss passed. The browser
pass was still the only evidence for what veriss cannot show (claim 4's button alignment, claim 5).

## veriss findings fixed

The first `veriss-svelte` run on every file, then each finding and its fix (E error, W warning, U not checked,
I info outside the recommended rules).

| Component | Finding | Fix |
|---|---|---|
| App | E `E_SCOPE_ESCAPE` `.app :global(.header) { border-bottom … }` (a parent drawing the child's rule) | The rule moved into AppHeader's own `.header` |
| FilterTabs | 8 states for `filter === 'all' / 'unread' / 'read'`, two tabs active at once among them | (veriss bug, fixed below) then `<script lang="ts">` with `type Filter = 'all' \| 'unread' \| 'read'`: 3 states |
| FilterTabs | W `W_LINT_ANALYSIS_FAILED` "Ambiguous layout contracts for .tab.active" once `:focus-visible` had `position: relative; z-index: 1` | (veriss bug, fixed below) |
| FilterTabs | U `U_A11Y_ARIA_VALUE` ×6: `aria-pressed={filter === 'all'}` is a placeholder | `aria-pressed={filter === 'all' ? 'true' : 'false'}`: both values checked |
| FilterTabs | I `E_A11Y_FOCUS_CONTRAST` 2.16:1 (orange `#f0a000` outline on white) | `#1a1a1a` outline, 2px outside the tab |
| FilterTabs | I `W_A11Y_FORCED_COLORS` `.tab.active` has no border | Every tab has a 1px border |
| FilterTabs | E `E_A11Y_TEXT_RESIZE` at 200% text "Unread" needs 101.41px, gets 95.54px | Padding 8px 4px and `overflow-wrap: anywhere` |
| AppHeader | W `W_TEXT_DYNAMIC_UNBOUNDED` `.badge` dynamic text on one line with no bound | `data-text-max-length="3" data-text-chars="0123456789"` |
| AppHeader, BookCard | U `U_LAYOUT_FLEX` "give it a maxInlineSize contract" (`.title`, `.badge`, `.toggle`, `.tag`) | `--font system-ui=…` for static text; the toggle label as `{#if read}Mark unread{:else}Mark read{/if}` (two static texts); tags `data-text-max-length="20" data-text-one-line` |
| AddForm | U `U_LAYOUT_GEOMETRY` input intrinsic size not modelled | `.field { display: block; width: 100%; height: 40px }` |
| AddForm | U `U_LAYOUT_GRID_FR` the Add button spanning the `auto` label column below 480px | Label and input in an inner grid; the button on its own row (from 480px, its own column) of the outer grid |
| AddForm | I `W_A11Y_FORCED_COLORS` `.button` has no border | `border: 1px solid transparent` |
| EmptyState | U `U_LAYOUT_GEOMETRY` `justify-items: center` with no columns | `grid-template-columns: minmax(0, 1fr)`, `text-align: center` |
| EmptyState | I `W_A11Y_P_AS_HEADING` bold `<p>` as heading | `<h2>` |

Each child was then checked again in its parent's place (second `--page-css`, see README.md): no new finding.

## What is left Unknown, and why that is acceptable

The final `pnpm run check` prints info lines only, no error, no warning.

| Info | Where | Why it stays |
|---|---|---|
| `U_LAYOUT_CHILD_SIZE`, `U_LAYOUT_CHILD_HOST`, `U_A11Y_CHILD` | App (its 4 children), BookList (BookCard, EmptyState) | The children are checked by their summaries (ADR-0031). The page and the list ask for a child's own width or height (an auto grid column, an automatic height), which a summary does not give, and a child's contrast was judged over what lay behind it in its own run. The children are also checked in their own runs, in their parent's place. |
| `{expression} text is rendered as placeholder text` / `2 text box(es) sized by assumption` | AppHeader (badge), BookCard (title, author) | Book data is arbitrary. The title is clamped and breaks anywhere, the author ellipsised (no overflow whatever the length), the badge bounded to 3 digits; the long-URL title was checked in the browser (claim 6). A gap remains for multi-line dynamic text: `docs/issues-drafts/07-dynamic-multiline-long-word.md`. |
| `dynamic attribute onclick / onsubmit / aria-label … placeholder value` | AddForm, FilterTabs, BookCard, AppHeader | Event handlers do not render; the badge's `aria-label` is a non-empty name either way (claim 7 read the real one). |
| `text of props typed as literal unions (filter) is each of their values` | FilterTabs | The point: each filter value is a state. |
| `{#each} is checked at 0, 2 items` | BookList, BookCard | 0 is the empty state, 2 the layout of several. |
| UA default colours, 16px root, 200% text | every file | Stated assumptions; the page sets `color-scheme: light` and its own colours. |

## Mutants: is a broken claim caught statically?

`pnpm run mutants`: each mutant is one edit in a copy under `visual/.mutants/` (deleted afterwards, never in `src/`),
checked with the same three veriss-svelte runs, built, and looked at in Chromium. The veriss column lists only the
lines the unmutated app does not get.

| Mutant (claim) | Edit | veriss-svelte | Chromium | Verdict |
|---|---|---|---|---|
| `badge-shrinks` (1) | `.badge { flex: 0 1 0%; overflow: hidden }` instead of `flex: none` | E `E_LAYOUT_CONTENT .badge requires 23.63px but receives 0px` | Badge 20px wide for 29px of content: the count is cut ([shot](screenshots/mutant-badge-shrinks.webp)) | **caught** |
| `form-no-wrap` (2) | The form one row at every width | E `E_A11Y_TEXT_RESIZE` at 200% text (`.row` needs 232px) | At 320px the button stays beside a 176px input ([shot](screenshots/mutant-form-no-wrap.webp)) | **caught indirectly**: "the button goes under below 480px" is an intent veriss cannot know; it caught that the row breaks at 200% text |
| `card-min-300` (6) | `.card { min-width: 300px }` | E `E_LAYOUT_ITEM_SIZE .card.read requires 300px but receives 294px at viewport 326px`, only with `context/in-card-cell.css`; checked alone it is silent | At 320px the cards stick 12px out of the column, past the tabs' edge ([shot](screenshots/mutant-card-min-300.webp)) | **caught, given the parent's place** |
| `card-min-width` (6) | Columns `repeat(2, 1fr)`, no `min-width: 0` on the cell and card, no `overflow-wrap: anywhere` on the title | U `U_LAYOUT_GRID_FR .list: a bare fr column … its minimum is not known` | The URL title widens the first column: the page is 1221px wide at 768 ([shot](screenshots/mutant-card-min-width.webp)) | **not caught** (Unknown, not a pass). With `minmax(0, 1fr)` kept and only `overflow-wrap` removed, nothing at all: the title is a placeholder with no long word. Issue draft 07 |
| `card-min-width-unclamped` (6) | The same, and the title not clamped | Same Unknown | Same 1221px | **not caught** (Unknown) |
| `button-not-pinned` (4) | No `margin-top: auto` on the toggle | nothing | Toggles 24px apart within a row ([shot](screenshots/mutant-button-not-pinned.webp)) | **not caught**: alignment across sibling components is no rule |
| `read-opacity` (4) | Read card `opacity: 0.45` instead of grey colours | U `U_A11Y_CONTRAST … opacity 0.45 blends the text with what lies behind it` ×6 | Title about 2.9:1 on white ([shot](screenshots/mutant-read-opacity.webp)) | **not caught** (Unknown, not a pass). Issue draft 06 |

### Scoped CSS and collisions

The app is built so collisions are possible: `.title` in AppHeader (24px, `#1a1a1a`), BookCard (18px, clamped) and
EmptyState (16px, `#4a4a4a`); `.button` in AddForm (filled) and BookCard (outlined). In the built app, the rules
Chromium matched for each of those elements (DevTools protocol `CSS.getMatchedStylesForNode`, `measure.json` →
`matchedRules`) are the reset and that element's own `.title.svelte-xxxx` / `.button.svelte-xxxx`: no rule of another
component reaches it, and the computed styles differ as written (`measure.json` → `scoped`).

| Mutant | Edit | veriss-svelte | Chromium | Verdict |
|---|---|---|---|---|
| `global-title` (a) | BookCard's `.title` → `:global(.title)` | E `E_SCOPE_ESCAPE` | AppHeader's `.title` gets `display: flow-root`, `overflow: hidden`, `-webkit-line-clamp: 2`, `overflow-wrap: anywhere` (measured at 1280; its own font size and colour win on specificity). EmptyState's `.title` matches the same unscoped rule (inferred, not shot) | **caught** |
| `parent-deep` (b) | App: `.app :global(.card .title) { color: #b00020 }` | E `E_SCOPE_ESCAPE` | Every card title red, the read card's grey overridden ([shot](screenshots/mutant-parent-deep.webp)) | **caught** |
| `unmatched` (c) | EmptyState: `.card .title { … }` | W `W_CSS_SELECTOR_RELATION` | Nothing (Svelte drops the rule) | **caught** |
| `scoped-into-child` (e) | BookList: `.item .title { … }` (`.title` is inside BookCard) | W `W_CSS_SELECTOR_UNMATCHED`, after fix 3 below; before it, nothing | Nothing (Svelte drops it as `css_unused_selector`) | **caught** (was a veriss gap) |
| `page-css-title` (d) | `src/page.css`: `.title { letter-spacing: 2px }` | No scope finding (page CSS is global by design); new Unknowns (`U_LAYOUT_FLEX`): letter-spacing stops text measurement | Every `.title` in every component gets it | **as designed**: page CSS is not a collision |

No leak the browser showed went unreported: every leak (a, b) is `E_SCOPE_ESCAPE`. What veriss does not do is say
*where* a `:global` rule lands (the other component's analysis does not include it); the escape itself is the finding.

## veriss changes made from this

Each with a failing unit test first.

1. **`W_LINT_ANALYSIS_FAILED: Ambiguous layout contracts`** (`packages/veriss/src/layout/engine.mjs`): every focused,
   hovered, pressed, dark or scroll-zero re-layout ran on one shared copy of the tree, and the layout writes contracts into
   the tree it is given, so the second focused re-layout of a component with two focusable boxes and a layout-changing
   `:focus-visible` threw. Each re-layout now gets its own copy. Test: `packages/veriss/test/focus-shift.test.mjs`.
2. **Literal-union props that are only compared** (`packages/adapter-core/src/index.mjs`, the svelte adapter): `filter ===
   'all'` etc. were independent booleans when `filter` was never rendered as text, and a prop typed by a local alias was
   not read. Test: `packages/svelte-adapter/test/adapter.test.mjs` ("a literal-union prop that is only compared").
3. **A scoped selector into a child component** (`packages/veriss/src/layout/selector-usage.mjs`): `.item .title` with
   `.title` in a child was taken as "may match the child's unseen content" and never reported, although Svelte scopes every
   compound (the README claimed agreement with `css_unused_selector`). With `scope.ancestors: 'scoped'` only selectors
   whose `:global` part reaches out look behind a boundary. Test: `packages/svelte-adapter/test/adapter.test.mjs` ("a
   scoped selector does not reach into a child component").
4. **`--page-css` repeatable** (`packages/adapter-core/src/cli.mjs`): needed to check a child in its parent's place
   (the reset, then the place). Test: `packages/adapter-core/test/cli.test.mjs`.

Filed, not fixed: `docs/issues-drafts/06` (opacity contrast), `07` (long words in multi-line dynamic text), `08`
(`data-noshift` across components), `09` (the "maxInlineSize contract" hint).

## Friction log

Every question the docs did not answer while building, and where it is answered now.

| # | Question | Resolution |
|---|---|---|
| 1 | How is a child component treated, and how do I check the whole app rather than one component? | Doc: svelte.md "1 つのコンポーネントでなく、アプリを検査する" (each file alone, as if in the body; no composition) |
| 2 | In what width is a child checked? The card never gets 320px, it gets a 288px cell | Doc + code fix 4: `--page-css` is repeatable; give the parent's place as body CSS (`context/*.css`); `--viewport` stays the screen width because the child's `@media` reads it |
| 3 | What page CSS do I pass? Is it scope-checked? | Doc: svelte.md "ページの CSS に何を渡すか" (the global stylesheet as imported; not scope-checked; its unmatched selectors are not reported) |
| 4 | Does `--font` work with `system-ui`? | Doc: yes, it matches the first family, and measures with the given file, not the OS font |
| 5 | How are props treated (booleans, unions, JSDoc)? Why 8 states for 3 tabs? | Code fix 2 + doc ("props と状態について") |
| 6 | `aria-pressed={bool}` gives `U_A11Y_ARIA_VALUE`: what to write? | Doc: a literal conditional |
| 7 | A ternary text label is not measured | Doc: write `{#if}` branches |
| 8 | "give it a maxInlineSize contract": how, from Svelte? | Doc (svelte.md, guide README.md) + issue draft 09 |
| 9 | `data-text-max-length` on a wrapping title does nothing | Doc (it needs one line) + issue draft 07 |
| 10 | Can `data-noshift` say "the header does not move when the list (a child) empties"? | Doc (no: check it in the browser) + issue draft 08 |
| 11 | What to do with each info line, and with "outside the recommended rules"? | Doc: the table in svelte.md "残る Unknown と info をどう扱うか"; here all three were real |
| 12 | `W_LINT_ANALYSIS_FAILED` on a focus style | Code fix 1 |
| 13 | `U_LAYOUT_GRID_FR` for a button spanning an `auto` column | Doc ("直すときに効いた書き方") |
| 14 | Opacity-dimmed text gets no contrast verdict | Doc (guide README.md "検出しないもの") + issue draft 06 |
| 15 | Does veriss model Svelte's scoping, or analyse component CSS as global? Do two `.title`s collide? | Doc: svelte.md "スコープ付きの CSS と衝突" (per component, like the hash); code fix 3 for selectors into children |
| 16 | `--images` and `data-noshift` were on the brief's list: needed? | `--images`: no images in this app. `data-noshift`: the no-shift claim crosses components (item 10). Not a doc gap |
