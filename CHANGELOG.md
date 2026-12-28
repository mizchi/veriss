# Changelog

All packages of the workspace are released together from one `v*` tag, at one version: `veriss`
(packages/veriss), `veriss-adapter-core`, `veriss-react`, `veriss-svelte`, `veriss-linaria`, `veriss-vue` and
`veriss-solid` and `veriss-tsrx` (the first npm version of `veriss-vue` is 0.2.0, of `veriss-solid` 0.3.0). `release.yml` takes the
GitHub release notes from the section below whose heading starts with `## <version>`.

Findings are part of the interface: a release that adds a rule, adds an Unknown code, or turns a decided result into
another one is a minor release while veriss is 0.x, even when the API only gains exports.

## Unreleased

### Added

- Component summaries hold what depends on where the child is placed, and the parent judges it there (ADR-0031): the
  custom properties the child inherits (`root.custom`, `slots[].custom`), its small targets and the boxes that reach
  outside its root (`placement`), and its ids (`ids`). Pages that were `verified` with a child's summary though the
  expanded markup is a violation are now `U_LAYOUT_CHILD_SIZE`, `U_A11Y_CHILD` or `E_A11Y_DUPLICATE_ID` (#284, #285,
  #286, #287). A `:root` rule of the page no longer makes every child `U_SUMMARY_SCOPE`.
- `veriss`: `boxesByPath` gives a box its contract by its path. A contract may state the wrapping its widths were
  measured under (`wrapping`) and the whole font list (`font.stack`); where the CSS computes to another, the box is
  Unknown. A container is no longer `E_LAYOUT_TRACKS` by the width of a text whose font differs from its contract's.
- `veriss`: `text-indent` and `text-align-last` on an inline element that is a flex or grid item, floated or absolutely
  positioned were left out as doing nothing, and the page could be `verified`; they are Unknown, as on a block.
- `veriss`: an `<input>` (text-like or range) or `<textarea>` without `min-width` in a flex row or a grid column with an
  automatic minimum (`1fr`, `auto`, no `grid-template-columns`) was taken to shrink to nothing, and a layout that it
  overflows could be `verified`. Its default width is its minimum there and is not known, so the layout is Unknown;
  `min-width: 0` decides it.
- `veriss-playwright`, `measure: true`: a width that is not the text's content width is no longer supplied
  (`text-indent`, a break inside a word such as `)(`, a transform or zoom, another fallback font or `white-space` at other
  widths), which passed rows that overflow (#257). A box named by several Unknowns is measured once, `unresolved` names
  the contract asked for, no class is added to the analysed tree, and a change of the snapshot's problems drops the
  measurements (#258).
- `veriss-playwright`, `measure: true`: a `<button>` without a px width is measured, in the browser's control font too, and
  so is text with `line-height: normal` (#231). In `veriss`, a font contract may leave out `lineHeight` where it gives
  widths only, and may name the values that are the UA's on a form control (`font.ua`); where the CSS sets one of them,
  the box is Unknown.
- `veriss-playwright`, `measure: true`: a text-like or range `<input>` and a `<textarea>` at the browser's default width are
  measured (#231). `veriss` takes the width as a box contract, `control: {inlineSize, style}`, and uses it where the
  field's style is the one it was measured under; `reportControlStyles` reports that style, and the Unknown names the
  contract in `needs`. An `<input>` with `flex: 1` and no `min-width` is measured on a copy in an empty page of the same
  browser. A text whose `font-optical-sizing` a media query sets is no longer measured: a row that overflows
  at another width could pass.
- `veriss`: a `repeat(auto-fill, …)` or `repeat(auto-fit, …)` grid inside a `1fr` column (or a grid with no columns set) is
  checked. It was Unknown. Inside an `auto` column or a flex item, or with a
  `max-width` or `min-width` on it, it still is.
- `veriss`: grid tracks in rem and em are read (`repeat(auto-fill, minmax(16rem, 1fr))`), and so is `min(100%, 21rem)`: only
  `min(21rem, 100%)`, in px, was. rem needs a known root font size, and em a px font size on the grid.
- `veriss`: a drop-down `<select>` and an `<input type="color">` with a definite width are checked as boxes of that width
  (#317); a select's options no longer make its row Unknown. A list box (`multiple`, `size`), `appearance: base-select`,
  `box-sizing: content-box` and a width taken from the options stay Unknown.
- `veriss`: an `<input>` or `<textarea>` with a percentage `flex-basis` and a `min-width` (`flex: 1; min-width: 0`) is
  checked at the width its row gives it. It was Unknown.
- `veriss-react`, with a `store`, reads modules as it does without one: a stylesheet a CSS module composes from
  (#288), and a module that only `resolveModule` has the text of, which threw (#289). With
  `nodeModuleResolver({store})`, and so in `veriss-solid`, a candidate that is not a regular file is passed over instead of
  waited for (#291), and one that cannot be read is an error instead of another file being checked (#292).
- `veriss-react`: with a shared `store`, a check whose `resolveModule` resolves a child's imports to other modules no
  longer takes the summary made for the first one, which could miss a violation (#290). `veriss-adapter-core` exports
  `storeResolver`, and `storedSummary` and `summarizeGraph` take `resolve`.
- `veriss` (with `defaultColors`): the text of a link without a declared color is judged in the user agent's link
  colors, #0000ee unvisited and #551a8b visited, at the lower contrast. It was `U_A11Y_CONTRAST` ("color ua-link is not
  a modeled color"). The unvisited color is measured in Chromium, Firefox and WebKit; the visited one in Firefox.
  The `defaultColors` assumption names them. Where a `:visited` rule may repaint a link (the analysis does not
  apply those rules), the link stays Unknown.
- `veriss-tsrx` (isle and react targets): an async component that awaits in the block of a `@try` is read. The Solid
  compile, from which these targets take only the stylesheet, refuses `await` (TSRX2021); the awaits are blanked for it.
  The block is read with the awaited value unknown, beside `@pending` and `@catch`, so a `noshift` contract compares
  the three. The Solid target still refuses `await`.
- `veriss-adapter-core`: an incremental store (ADR-0032). `createSourceStore()` holds the source files as inputs and
  the component summaries as values derived from them, keyed by content; after `store.refresh()` only the summaries
  whose files changed, and those of the components that render them, are made again. `storedSummary` makes a summary
  in a store for any adapter. `veriss-vue` (`analyzeVue`) and `veriss-tsrx` (`analyzeTsrx`) take `store`, and
  `analyzeVue` reads files through `readFile`. `veriss-react` (`analyzeReact`, and so `analyzeSolid`) and
  `veriss-svelte` (`analyzeSvelte`) take `store` too; `nodeModuleResolver({store})` resolves through it, so a module
  created where an import resolves is seen after a refresh. `veriss-vue`, `veriss-solid` and `veriss-svelte` use one
  store for the files of a run. The results are those of a check without a store.
- `veriss-tsrx --component Name` checks one of the components a module exports (the `component` option); without it a
  module that exports several stays `U_TSRX_COMPONENT`.
- `veriss-tsrx`: a child's summary is made from its component's part of the module (`componentSlice`: its
  declaration, the statements that declare nothing, and the declarations these reach by name; the rest blanked at the
  same lines and columns). In a store (`storedSummary`'s `slice`), an edit of another component of the module that leaves this
  part as it was no longer makes the summary again. The results are those of a summary made from the whole module.
- `veriss-react`, `veriss-solid`: a child's summary is made from its component's part of the module too (`reactSlice`:
  only another function the component does not reach, and that reads no CSS Module binding, is blanked). In a store,
  an edit of such a function no longer makes the summary again. `veriss-adapter-core` exports the slice
  (`sliceModule`), and `summarizeGraph` takes `slice` and gives `analyze` the source to read as its fourth argument.
- `veriss-tsrx`: in the value dialect (`react`, `isle`), a component defined in the same module is expanded where it is
  used: its props are the values the caller passes, the choices it makes on a value the caller passed are the caller's,
  its own (an isle `track`) are per use, and its scoped `<style>` applies to its elements. An imported component,
  children, a spread, recursion and nesting deeper than `maxDepth` (8) stay `U_TSRX_CHILD_COMPONENT`. In both
  dialects only the `<style>` blocks of the component checked (and of the children expanded in it) are read, so the
  rules of the module's other components are no longer `W_CSS_SELECTOR_UNMATCHED`, and a selector warning is at the
  line of its rule in its own `<style>`.
- `veriss-adapter-core`: the analyses that make the component summaries share a memo (`createAnalysisMemo`, ADR-0032
  stage 5): an analysis with the same markup and options is made once. A store holds one (`store.analyses`) for all
  the summaries it makes, pruned at each refresh to what the last check used, so the summaries of one component named
  from two files no longer repeat its analyses. `veriss-vue` on `examples/vue-app` makes 236 analyses instead of 316.
- `veriss`: a column flex item with `flex: 1` (a zero or px basis) and no `min-height` is laid out: its automatic minimum
  is its content's height. It was Unknown.
- `veriss`: `padding` and `gap` take viewport units, `calc()`, `min()`, `max()` and `clamp()`
  (`padding: clamp(24px, 5vw, 64px)`), which were `U_LAYOUT_CSS`: the analysis splits where the function changes its
  argument. `margin` takes them where the value is constant over the analysed range. Still Unknown: a percentage inside, a margin that
  varies with the viewport, and a varying padding on a flex item or in a content-sized track or box.
- `veriss`: `env(safe-area-inset-*)` is read inside `calc()`, `min()`, `max()` and `clamp()` in paddings, gaps, widths and
  heights (`calc(64px + env(safe-area-inset-bottom))`), as it was alone and in insets: the `safeArea` option's value on a
  `viewport-fit=cover` page, Unknown there without the option, 0 elsewhere.
- `veriss`: grid columns `minmax(<px>, max-content)`, `minmax(<px>, auto)` and `minmax(<px>, min-content)` are laid out: from
  the px width up to their items' content width, by the free space.
- `veriss`: a grid with no `grid-template-columns` whose items change in a media query (a width, a padding, `display`) has its
  column sized in each part of the range, as a grid that lists its columns; it was Unknown.
- `veriss`: `flex-direction: column` with `flex-wrap: wrap` is laid out where no height breaks it (an auto height, or one that
  holds all its items), as a column that does not wrap; its min-content width is known, so a `1fr` or `min-content` grid
  column can hold it. Where a height may break it, it is still Unknown.

### Added

- `veriss-tsrx` (packages/tsrx-adapter): checks [TSRX](https://github.com/tsrx-org/tsrx) components (`.tsrx`) in two
  dialects, picked by the target (`target`, `--target` in the CLI, else the module's imports). The value dialect (`react`, `isle`) reads the
  `.tsrx` by its own meaning: an `@for` item is its value and its index a number, props are enumerated from their types (an optional array prop also absent).
  The solid dialect (`solid`, the default) compiles with the TSRX Solid target (`@tsrx/solid` 0.4.21, pinned) and reads
  the output with `veriss-solid` in its Solid 2.0 dialect. In both, `@if`, `@for`, `@switch` and `@try` are states,
  scoped `<style>` blocks apply through the compiler's classes, and findings are at their `.tsrx` lines. New Unknown
  codes: `U_TSRX_TARGET` (a target not read), `U_TSRX_COMPONENT` (several exported components and none named),
  `U_TSRX_FOR_KEYED_ITEM` (solid: a keyed `@for` whose markup reads its item or index, which Solid 2.0 renders as
  accessors), `U_TSRX_FOR_INDEXED_ITEM` (solid: an `@for` with an index and no key whose markup reads its item),
  `U_TSRX_CHILD_COMPONENT`, `U_TSRX_SPREAD`, `U_TSRX_STYLE`, `U_TSRX_DYNAMIC_CLASS`, `U_TSRX_STATEMENT`,
  `U_TSRX_STYLE_APPLY`, `U_TSRX_EXPRESSION` and `U_TSRX_LIMIT` (value dialect); `veriss-solid`'s Unknowns are reported as
  `U_TSRX_*`. See [ADR 0030](docs/adr/0030-tsrx-adapter.md).
- `veriss/component-summary`: `inferSummary` infers a component's summary from its analysis: the host widths (the inline
  size a parent allocates to the root) where every state fits, where one overflows and where the analysis is Unknown,
  with exact rational ends, the reason of each range, `root.fills` and a fingerprint of the inputs. Where the
  viewport's widths cannot stand for the host's, every width is Unknown (`U_SUMMARY_VIEWPORT`, `U_SUMMARY_HOST`,
  `U_SUMMARY_ROOT`). Checked against Chromium, Firefox and WebKit (`e2e/layout-component-summary.spec.mjs`). See
  [ADR 0031](docs/adr/0031-component-summary.md) (stage 1).
- `veriss/component-summary`: `checkChildren` and `childPlaceholder` check a parent against its children's summaries
  (ADR 0031 stage 2). New codes: `E_LAYOUT_CHILD_HOST` (the parent gives a child a width its summary violates; a
  recommended lint error), `U_LAYOUT_CHILD_HOST` (a width the summary calls Unknown or did not analyse) and
  `U_LAYOUT_CHILD_SIZE` (the parent's layout asks for the child's own width or height). Checked against Chromium, Firefox
  and WebKit (`e2e/layout-component-summary-parent.spec.mjs`).
- `veriss-tsrx`: `analyzeTsrx` takes `resolve: file => source` and resolves the `.tsrx` modules a component imports;
  `summarizeModules` summarizes the graph of components from its leaves (ADR 0031 stage 4). New code: `U_SUMMARY_CYCLE`.
  `veriss/component-summary`: `unknownSummary`. `veriss-adapter-core`: the assumptions of the summaries used are listed
  in `coverage.assumptions`. The CLI resolves the imports of the files it is given.
- `veriss-adapter-core`: with a viewport height, a state whose layout stops on a child's or the children's height
  (`U_LAYOUT_CHILD_SIZE` / `U_LAYOUT_SLOT_SIZE` with `axis: 'block'`) is read again without block sizing, and its
  inline-axis results are kept (the report's `blockAxis` says the block axis is Unknown); not where the inline axis may
  follow heights (a scrollbar with a width, `vh` and other height-relative lengths, `aspect-ratio`, vertical writing
  modes, height queries, multi-column, % heights with replaced elements). `veriss/component-summary`:
  `withBlockAxisUnknown`.
- `veriss/component-summary`: `slotPlaceholder` and `checkSlots` read where a component renders its children (ADR 0031
  stage 3); `inferSummary` fills `slots`, and `checkChildren` checks the markup a parent passes (`content`) at the width
  of the child's slot. New codes: `OBLIGATION` (info: the width the children get) and `U_LAYOUT_SLOT_SIZE` (that width
  depends on what is passed). Checked against Chromium, Firefox and WebKit (`e2e/layout-component-summary-slot.spec.mjs`).
  The boxes for a child's root and for children are custom elements (`veriss-child`, `veriss-slot`) that selector checks
  do not count as the component's elements; an author rule that reaches one with a declaration that may move it makes it
  Unknown (the report's `placeholderRules`). A summary records the inherited values its root took (`root.inherits`,
  `slots[].inherits`, from the report's `inheritedContext`); a parent that gives other values is `U_LAYOUT_CHILD_SIZE`,
  and children passed into a slot are analysed with the values its ancestors give.
- `veriss-adapter-core`: the slot boundary (`boundary('slot', 'children', …)`) and passed children
  (`<!--isle-children:ID-->`); a `host` option with no `viewport` is analysed over the host range. `veriss-tsrx` (value
  dialect) and `veriss-react`: `{children}` is a slot, not placeholder text; tsrx checks JSX children passed to a child
  with a summary through it.
- `veriss-adapter-core`: `analyzeStates` takes `summaries`, and the result lists the summaries it used in
  `dependencies`; `boundary` takes the tag's line. `veriss-tsrx`: the value dialect takes `summaries` and expands a
  child of the module only where the parent asks for its own size (`expanded`).
- `veriss-adapter-core`: `analyzeStates` takes `host: {min, max}`, the authored `host: fill <min>px <max>px` given by
  the caller, and the result carries the `host` it placed the root by.
- `veriss-react`: `expandReact` and `analyzeReact` take `lineMap`, a function that maps a position in the module to the
  position in the source another compiler generated it from.
- `veriss/component-summary`: a summary records the root's height at each host width (`root.block`, from an analysis
  with block sizing given as `inferSummary`'s `blocks`), and a parent checks its block axis with it: the boxes after a
  child, its own height, a fixed height that holds the child (`blockProfile`, `heightDependent`). A child that renders
  its children has its height as a function of theirs (`veriss-adapter-core`'s `slotHeights`), composed with the
  children the parent passes. A parent that stretches or fixes the child's height is `U_LAYOUT_CHILD_SIZE` on the block
  axis. `veriss-tsrx` summarizes with heights when the component checked has a viewport height. Checked against Chromium,
  Firefox and WebKit (`e2e/layout-component-summary-height.spec.mjs`).
- `veriss/component-summary`: a summary records the root's min-content and max-content widths (`root.intrinsic`, from
  analyses with `veriss-adapter-core`'s `intrinsic` option), and a parent that sizes a child by its content (an auto
  track, a grid's implicit column, a flex item, shrink-to-fit) is checked with them (`contentWidths`). Where the parent
  passes children that change them, they stay Unknown. Checked against Chromium, Firefox and WebKit
  (`e2e/layout-component-summary-intrinsic.spec.mjs`).
- `veriss/component-summary`: a summary's host verdicts are the layout's alone; the child's accessibility findings are
  in a column of their own (`accessibility`), which a parent checks at the width it gives the child and at the width of
  the slot for the children passed. A contrast or target-size violation is reported with the child's code; any other
  (a list item outside a list, a label elsewhere) may depend on where the child is placed, and is `U_A11Y_CHILD`
  (Unknown). An accessibility Unknown of the child no longer makes its widths Unknown.

- `veriss-react`, `veriss-solid`, `veriss-linaria`: given the component's `file`, the components it renders (functions
  of its module, and relative imports read through `resolveModule`) are summarized from the leaves, and each tag is
  checked by its child's summary (ADR-0031) where it was `U_REACT_COMPONENT`. A tag given `className`, `style`, a
  spread or a prop that may be markup (anything but a string, a number or a boolean the analysis can show), and a tag
  whose name the component binds itself (a prop, a parameter), stays `U_REACT_COMPONENT`. The plain stylesheets the graph imports or re-exports (`import './x.css'`, through
  `export … from` too; not through `import type`) are now read as the page's CSS; one that does not resolve, or one
  only an import of type specifiers brings (kept under `verbatimModuleSyntax`), is `U_REACT_STYLESHEET` (Unknown). The `veriss-solid` and `veriss-linaria`
  CLIs read relative imports from the file system. Pass `summaries: false` to keep the previous behaviour.
- `veriss/component-summary`, `veriss-adapter-core`: a summary records the elements the child renders and the rules
  it was analysed with (`markup`). A rule of the parent that may style the child's elements otherwise than where its
  summary was made (one the child was not analysed with, or one that matches by ancestors or siblings), and a rule that
  may reach the children passed through the child's markup or from the child's own CSS, is `U_SUMMARY_SCOPE`
  (Unknown). `summarizeGraph` builds the summaries of a component graph for any adapter.
- `veriss-vue`: given the file, the `.vue` children a component imports are checked by their summaries (ADR-0031), with
  the default and the named slots (`<template #name>`, or `v-slot` on the tag) at their own widths. A tag that
  something falls through on (a class, a style, an attribute that is not a prop), or whose slot templates are under
  `v-if` / `v-for`, stays `U_VUE_COMPONENT`; `--compose` still expands every child. `defineModel()` is read as
  declaring its prop. The plain `<style>` blocks of the imported components are read as the page's CSS, in the order
  the modules load (a module's imports before it), each once, for the parent and for every child's summary.
- `veriss-svelte`: given the file, the `.svelte` children a component imports are checked by their summaries
  (ADR-0031). `{@render name()}` of a prop without a default and `<slot>` without fallback are slots by name; the tag's content,
  `{#snippet name()}` blocks and `slot="name"` elements are checked at their slot's width. Only `:global(…)` rules
  count as reaching a child's elements (`scope.reach` in `veriss-adapter-core`), and those that are `:global(…)` alone
  in the imported components are read as the page's CSS.
- `veriss/component-summary`, `veriss-adapter-core`: named slots. A slot boundary with a name other than `children`
  becomes a slot of that name in the summary (`slots[].name`), and the markup a parent passes to it
  (`<!--isle-children:K slot=NAME-->`) is checked at that slot's width. Markup passed to a name the child has no slot of
  is `U_LAYOUT_SLOT_SIZE`.
- `veriss/component-summary`: a slot in a grid is no longer `U_LAYOUT_SLOT_SIZE` for being in a grid. The children passed
  take the cell of the box that stands for them, and the engine finds where that cell's width depends on its item (an
  `auto` column, the implicit one): there it is still Unknown. Elsewhere (`minmax(0, 1fr)`, fixed columns) the slot is the
  cell's width (`slots[].item: "grid"`), and the children are checked at it where their root lays out as an item there as
  it does in block flow. A root that does not (`root.gridItem` names why: inline-level, floated, out of flow, placed by
  `grid-row` / `grid-column`, `order`, `justify-self`, an auto inline margin, `aspect-ratio`) is `U_LAYOUT_SLOT_SIZE`.
- `veriss`: a text field, a textarea or an image with a percentage width no longer keeps a column or an item sized from
  its content Unknown: it adds its padding and border there, whatever its default width. A select does beside a wider box,
  or with `appearance: none`.
- `veriss`: a table with `border-collapse: collapse` is laid out where its lines differ, such as one underlining its rows
  (`border-bottom` on the cells or on the rows, with or without the last one). Each line is the widest border on it. A line
  whose width changes along the table stays Unknown.
- `veriss`: a table with cells hidden by `display: none`, in every row alike, is laid out without them, also where a media
  query hides them in a part of the viewport range.
- `veriss`: a table cell may hold inline-level boxes (a status pill, a button), laid out on their line as in any block.
- `veriss`: the columns of an automatic table are sized by cells that hold elements (a pill, a stack of texts), not only by text.

### Fixed

- `veriss`: an automatic table narrower than its columns’ max-content widths was laid out as Chromium does with no `ua`, where WebKit shares the room between the columns in another way: Unknown, but where the browsers agree.
- `veriss`: an automatic table whose viewport range reaches below its minimum width was Unknown as a whole, from an internal error; one with a px width below what its columns need is Unknown with that width in the message.
- `veriss`: an automatic table with an odd collapsed line (`border: 1px solid` on the table alone) stretched past twice its contents is Unknown: WebKit’s columns were up to 5px off. The px `max-width` of a table with an auto width is honoured.
- `veriss`: `::before` and `::after` rules with a sibling combinator, a structural pseudo-class or `:has()` (`li + li::before`,
  `.x:first-child::after`) select their elements; the text they generate was missed, and the page was verified without it.
- `veriss`: the vertical margins of the blocks in a table cell collapse; they were added up, and wrong positions were verified.
- `veriss`: in a row of baseline-aligned cells, margins and text inside a box of a px height move the baseline; they were missed,
  and such cells are now Unknown.
- `veriss`: margins no longer collapse through a block with `container-type`, `align-content` or `contain: content`, nor out of the
  bottom of one with a minimum height (Unknown). Generated content of a `display: contents` box or a table row is Unknown.
- `veriss`: a hidden first row (`thead { display: none }`) no longer sizes the columns of a table; the analysis verified wrong
  column widths.
- `veriss`: a height or a width limit that a table's row group sets on its rows or cells through a custom property is read.
  It was missed, and rows of the wrong height were verified.
- `veriss`: a percentage width of an item in a column flex container is that part of the container, whatever the item's
  margins. They were subtracted first: an item too narrow, and one that sticks out of its container verified.
- `veriss`: an auto row of a grid with a height, holding an item with a `min-height`, grows from that minimum only as far as
  the height allows. It was always as tall as the content: a false `E_LAYOUT_TRACKS` on the grid, and wrong positions.
- `veriss`: container queries are answered where a column or an item is sized from its content and the grid or flex box
  is itself the container. An unnamed query was taken not to match there (a false `E_LAYOUT_ITEM_SIZE`), or was answered
  by an outer container; a named one ended in an internal exception. A query that reaches a container whose size is not
  known at that point is Unknown, and so is `container-type` on a `display: contents` box.
- `veriss`: `E_LAYOUT_IMAGE_SIZE_UNDECLARED` no longer assumes that container queries do not match: an image whose size
  only a container query declares, or that one hides, is Unknown (`U_LAYOUT_IMAGE`) instead of an error.
- `veriss`: a grid column sized from its items (`auto`, `max-content`, `1fr`, …) counts each item in the column the layout
  places it in. It ignored `order` and the summary-first order of `details`, and counted a `display: contents` box as an item, so a column could get another item's
  width: a false `E_LAYOUT_ITEM_SIZE`, or a page verified with wrong positions.
- `veriss`: `flex: 1` in a column whose height is not definite (only a `min-height`, or its content's) starts from the
  content's height, not from 0, so a scrolling item there no longer passes at a height it does not have. A scroll
  container sized by its content shrinks below it in a column. A growing item with a `min-height` above its content,
  beside another growing item, is now Unknown: WebKit shares the space differently. A percentage height inside an item
  of such a column is resolved only where the item has a px basis (with `flex: 1` it is auto in the browsers): Unknown.
- `veriss`: `E_A11Y_LINK_IN_TEXT` is reported only for a link with text around it. A link alone in its block, such as an
  item of a navigation list, or beside only other links and separators, was reported too.
- `veriss`: an `<input>` with `overflow: hidden` in an automatic grid column was `verified` where Chromium and Firefox,
  which do not take `overflow` on an input, keep it at its default width and it overflows. It is Unknown now, except with
  a WebKit `ua`.
- `veriss`: the `flex` shorthand takes the basis lengths `flex-basis` takes (`flex: 1 1 14rem`, `flex: 0 0 5em`). It took
  only px, %, vw, vh and functions, so a valid rem basis was `U_LAYOUT_CSS` ("Invalid flex"). The longhand decides what
  is modeled: rem and em resolve to px, and the other units stay Unknown for their own reason.
- `veriss-adapter-core`: a `noshift` contract is checked in states whose only Unknowns are judgments that do not
  read the boxes (contrast, names, labels, roles, references). A link in the marked element left its contrast Unknown
  (without `defaultColors` the user agent's link color is not assumed), and that made the contract `U_LAYOUT_NOSHIFT`, its shift unreported.
- `veriss`: `content-visibility: auto` on a grid item in a bare `fr` column (`1fr`, `repeat(2, 1fr)`, `100px 2fr`) is
  `U_LAYOUT_CSS`, as in an `auto` column. A bare `fr` is `minmax(auto, fr)`: the column grows to the item's min-content
  on screen, and size containment makes that 0 offscreen, so the item and its neighbours change width (measured in
  Chromium, Firefox and WebKit: 200/100px on screen, 150/150px offscreen). It was verified. `minmax(<length>, fr)` is
  still admitted.
- `veriss-tsrx` (with `selectors`): a rule the tsrx compiler removes, as matching no element inside the element
  that holds its `<style>`, is reported as `W_CSS_SELECTOR_UNMATCHED` at its line. Such a rule (a misspelled class, or a
  selector naming the element that holds the `<style>` or one of its ancestors) never applies in the browser, and was not
  reported before. A nested rule is reported with its whole selector (`.tag .wrap`, not `.wrap`), and so is each rule
  with declarations in a rule the compiler empties (writes whole as `/* (empty) … */`).
- `veriss/component-summary`: a child whose analysis sized no box (an inline root) gave an accessibility Unknown (a
  contrast) as the reason of its host column; the reason is the layout's (`U_SUMMARY_ROOT`).
- `veriss/component-summary`: a parent that covers, clips or hides a child's tag (a fixed header over it) was verified,
  as the findings on the tag were dropped; it is `U_A11Y_CHILD` (Unknown), as the tag does not have the child's text or
  controls. The same for the box that stands for the children passed.
- `veriss/component-summary`: a child's contrast was judged against what lay behind it where its summary was made, and a
  parent that put it over another background, or gave it another color, was verified. The summary records that backdrop
  and color (`root.paint`, `slots[].paint`, from the engine's new `paintContext`); a parent where they differ is
  `U_A11Y_CHILD`, unless the child paints an opaque background and sets its color itself. The same for the children
  passed, against what lies behind the slot.
- `veriss/component-summary`: a child placed inside a list styled `list-style: none` was Unknown
  (`U_LAYOUT_CHILD_SIZE`, list-style-type differs) even where it has no list item, whose marker is the only box that
  reads it. A summary records `root.listItems`; where it is false (no `li`, `summary`, `display: list-item`, child
  component or children passed), the list style a parent gives is not a difference.
- A form control (a checkbox, say) whose box-sizing, min-width, min-height, padding or border width was left to the
  browser was Unknown with `Unsupported CSS pixel length: ua` or `Unsupported box-sizing`, naming no property. The
  Unknown now names the control and the properties to set; no verdict in the unit tests changed.
- `veriss-vue`: a component checked alone read its `<style scoped>` without the scope attribute, so `.box` weighed
  0,1,0 instead of Vue's `.box[data-v-…]` (0,2,0), and lost to a page rule such as `div.box`: a box that overflows in
  the browser was verified. It is scoped as Vue compiles it (what is reported still names the selectors and markup as
  written). A child's summary is made where its CSS loads: the plain `<style>` of the modules loaded after it (its
  parents) come after its CSS (`laterCSS`, a new `analyzeStates` option, and `summarizeGraph`'s `nodeOptions`), so a
  parent's plain rule of the same weight wins, as in the browser.
- `veriss/component-summary`: a grandchild's contrast Unknown in its parent (an unranged `U_A11Y_CHILD`) was left out
  of the parent's summary, and a page with that parent was verified; findings without a range are in the
  `accessibility` column at every width.
- `veriss`: a list, a definition list or a role that requires its children (role="list") counted the box that stands for
  a child component or the children passed as a stray child, and a list item component in a `ul` was violated; it is
  `U_A11Y_CHILD` (Unknown) over such a box, and role="list" no longer looks through it.
- `veriss`: the target-size check (`accessibility`) no longer fails the analysis on a target whose height is not known
  (an analysis without a viewport height, such as a summary's): it is `U_A11Y_TARGET_SIZE` where its width does not
  decide it.
- `veriss-tsrx` (value dialect): a contract written on a child component's tag is reported, as in the other
  adapters: `data-veriss="noshift: …"` there is `E_SCOPE_CONTRACT`, and an attribute veriss no longer reads is
  `E_CONTRACT_SYNTAX`, whether the child is checked by its summary, left Unknown or expanded in place. Both were
  ignored before.
- `veriss`: a negative `vmin` or `vmax` term (`calc(100px + -4vmin)`) took the other side of the viewport.
- `veriss`: `E_A11Y_SCROLL_END_COVERED` compared rows of different viewport ranges (a padding set by a media query was
  reported outside its range), and a last line covered whole at one width was not found in part covered at the others.

### Migration notes

- `veriss`: the sources are TypeScript, and the declarations are built from them instead of written by hand. No API or
  finding changes. A deep import (`veriss/src/<module>.mjs`) keeps its name and now has declarations, so a TypeScript
  caller of one may see type errors where it had `any`.
- `veriss-vue`: a child imported from a `.vue` file was `U_VUE_COMPONENT` without `--compose`; it is now checked by
  its summary, so a parent's check can find errors in it (`E_LAYOUT_CHILD_HOST`), and the Unknowns of a parent change
  (`U_LAYOUT_CHILD_*`, `U_A11Y_CHILD`, `U_SUMMARY_SCOPE` where the child was `U_VUE_COMPONENT`). A component's own `<slot>` with no fallback content is no longer
  `U_VUE_SLOT`: it is a slot (an `OBLIGATION` on its own, or `U_LAYOUT_SLOT_SIZE` where its width depends on what is
  passed). Pass `summaries: false` to keep the previous behaviour.
- `veriss-svelte`: a child imported from a `.svelte` file is checked by its summary where it was `U_SVELTE_COMPONENT`,
  and `{@render children()}` / `<slot />` are slots where they were `U_SVELTE_RENDER` / `U_SVELTE_SLOT`. Checking a
  parent now analyses its children too: `examples/svelte-app`'s `App.svelte` went from 0.1s to about 11s.

## 0.3.1 — 2026-12-20

Every attribute an author writes for veriss is now a declaration in `data-veriss`. The attributes veriss read before
are no longer read; each one still written is `E_CONTRACT_SYNTAX`, with the declaration that replaces it. This
changes results, which would make it a minor release by the rule above; it is released as 0.3.1 so that `^0.3.0`
ranges take it, and the error names each rewrite.

[Compare with 0.3.0](https://github.com/mizchi/veriss/compare/v0.3.0...v0.3.1).

### Migration notes


- **Peer ranges.** The checkers' peer ranges are `^0.3.1`. Install `veriss`, `veriss-adapter-core` and the checker you
  use at 0.3.1 together.
- **Attributes.** Write these declarations in `data-veriss` (several in one attribute, separated by `;`):

  | Before | Now |
  |---|---|
  | `data-text-max-length="40"` | `max-length: 40` |
  | `data-text-chars="0123456789"` | `chars: '0123456789'` |
  | `data-text-one-line` | `lines: 1` |
  | `data-text-free` | `text: free` |
  | `data-noshift="canvas"` | `noshift: canvas` (a name is required) |
  | `data-noshift-on="open loading"` | `noshift-on: open loading` |
  | `data-skeleton-outlet` | `skeleton: outlet` |
  | `data-skeleton` | `skeleton: placeholder` |
  | `data-a11y-equivalent="edit"` | `a11y-equivalent: edit` |
  | `data-a11y-essential="map"` | `a11y-essential: 'map'` |

  For example, `<h3 data-text-max-length="40" data-text-one-line>` becomes `<h3 data-veriss="max-length: 40; lines: 1">`.
  `noshift`, `noshift-on`, `skeleton`, `text` and the `a11y-*` names are read from the attribute only: in an
  `@veriss` rule they are `E_CONTRACT_SYNTAX`.
- **Messages.** A noshift finding names its element `[noshift: canvas]` (it was `[data-noshift="canvas"]`).
- **Generated attributes.** The adapters mark source lines with `data-veriss-src-line` and `data-veriss-src-in` (they
  were `data-src-line` and `data-src-in`). `veriss/runtime` reads `data-veriss-src-line` for a shift's `line`.
- **New exports.** `readVerissAttribute` and `verissValue` (`veriss`), and `declaresNoshift`
  (`veriss-adapter-core`).

## 0.3.0 — 2026-12-20

0.3.0 adds a Solid checker, and the component checkers read more of how components are styled: CSS Modules in React,
Solid and Vue, vanilla-extract in React and Solid, and a Vue component together with the children it imports. One
new error and several new Unknown codes can change a component's status.

[Compare with 0.2.0](https://github.com/mizchi/veriss/compare/v0.2.0...v0.3.0).

### Migration notes

- **Peer ranges.** The checkers' peer ranges are `^0.3.0`. Install `veriss`, `veriss-adapter-core` and the checker you
  use at 0.3.0 together; `^0.2.0` does not include 0.3.0.
- **A new error.** `E_CSS_MODULE_CLASS`: a component reads a class its CSS module does not define (`styles.titel`,
  `$style.titel`). The bundler gives `undefined`, so the element gets no class. A component that read such a class
  was checked without that class before; it is `violated` now.
- **`verified` may become `unknown`.** New Unknown codes: `U_CSS_MODULES` (a module class not known statically, a
  dashed class read in camelCase, `@value`, an unresolved module), `U_VANILLA_EXTRACT` (a value not known statically,
  or an API that is not read), `U_VUE_FALLTHROUGH` (attributes on a child's tag whose fall-through is not known,
  including a `class` to a child whose props are not read, and `v-bind="obj"`), `U_VUE_STYLE` (a scoped `<style>`
  that does not compile), `U_REACT_PORTAL` (Solid's `<Portal>`, whose content is rendered elsewhere), and `U_REACT_REMOVED_API` / `U_SOLID_REMOVED_API` (a Solid 1.x API in a
  2.0 component). A `<For>` / `<Index>` child that branches on its index is Unknown in `veriss-solid`.
- **`unknown` may become decided.** Components styled with CSS Modules or vanilla-extract, which were checked without
  their CSS, now get it, and their selectors are checked against the markup (`W_CSS_SELECTOR_UNMATCHED`,
  `W_CSS_SELECTOR_RELATION`, `E_SCOPE_*` at the module's file and line). `<style module>` in Vue, which was
  `U_VUE_CSS_MODULE`, is read, as is `useCssModule()` as a top-level const in `<script setup>`. An inline-level box
  alone between block siblings, grid items with inline auto margins, and text directly in a state's root are decided
  where they were Unknown.

### Added

- `veriss-solid`, with the `veriss-solid` CLI: Solid 1.x and 2.0 components (`<Show>`, `<For>`, `<Index>`, `<Switch>`,
  `classList`, `style` objects), styled with plain classes, solid-styled-components, CSS Modules or vanilla-extract
  (#206, #207, #224).
- CSS Modules (`*.module.css`) in `veriss-react` and `veriss-solid`, and `<style module>` in `veriss-vue`, with
  `composes`, `:global(…)` and local keyframes (#227, #235).
- vanilla-extract `.css.ts` modules in `veriss-react`, read statically with vanilla-extract's own CSS output (#208).
- `veriss-vue --compose`: a component checked with the `.vue` children it imports, scoped as Vue scopes them (#205).

### Changed

- The style and layout stages do less repeated work on long pages: sheets are parsed once per text, measurements
  with the same inputs are solved once, and style matching is indexed (#213, #215–#220, #222).

### Fixed

- `shorthandConflicts: 'warning'` applies to `style` attributes as it does to sheets, so a conflict in an inline
  style no longer stops the layout checks (#234).
- Grid column minimums count column flex items, growable row flex items and items placed by `place()`, which removes
  a false `E_LAYOUT_ITEM_SIZE` for an auto item after one placed by `grid-column` (#214).

### Not in the packages

- `veriss-playwright` (`packages/playwright-adapter`) is not published yet. It analyses a live page after its scripts
  ran (`analyzePage`, `checkPage`, `snapshotPage`), one element with its ancestors (`analyzeLocator`), and conditions
  of one app state (`checkContracts`) (#199–#202, #236, #237).
- `tools/blocker-weights.mjs` analyses pages in worker threads and splits a page into parts (`--split`) (#221, #223).

## 0.2.0 — 2026-12-12

0.2.0 adds responsive layout diffs, SPA skeletons, and authored constraints for component lint. Analysis now
covers more text and inline layouts, and reports missing image size declarations. Checkers report new findings
and can change a page's status between `verified`, `violated` and `unknown`.

[Compare with 0.1.2](https://github.com/mizchi/veriss/compare/v0.1.2...v0.2.0).

### Migration notes

- **Peer ranges.** The checkers' peer ranges are `^0.2.0`. Install `veriss`, `veriss-adapter-core` and the checker you
  use at 0.2.0 together; `^0.1.x` does not include 0.2.0, so a dependent pinned to `^0.1.2` stays on 0.1.2 until it is
  bumped.
- **`verified` may become `unknown`.** New Unknown codes (`U_LAYOUT_ABSOLUTE_OVERHANG`, `U_LAYOUT_ROUNDING`,
  `U_A11Y_ORDER`, `U_SVG_BOUNDS`, `U_A11Y_FRAME_OCCLUDED`, `U_A11Y_FRAME_INVISIBLE_BLOCKER`,
  `U_A11Y_CLIPPED`, `U_LAYOUT_TEXT_CLIPPED`, and `U_LAYOUT_BROWSER` for a text contract with no Firefox width under
  `ua: 'firefox'`) make some pages that used to be `verified` come out `unknown`. A CI step that asserts
  `status === 'verified'` should either accept `unknown` or list the codes it tolerates.
- **`unknown` may become decided.** Many former Unknowns are now decided (losing unmodeled declarations, flex automatic
  minimums, fit-content, `contain`, `clip-path`, `::-webkit-scrollbar`, an image alone in a link, …). A page that used
  to pass as `unknown` can now be `violated`.
- **Some errors are gone or renamed.** An absolute box that overhangs its containing block is no longer
  `E_LAYOUT_ABSOLUTE_START` / `_END` by itself; it is judged by its consequence (`E_LAYOUT_ABSOLUTE_CLIPPED`,
  `E_LAYOUT_ABSOLUTE_START` / `_END` only when unreachable or the scroll range grows by more than 24px, otherwise the
  warning `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH` or an exemption). Text overlaps that are occlusions move from
  `E_LAYOUT_TEXT_COLLISION` to `integrity.exempted`. Snapshot tests of findings will need updating.
- **UA profiles.** `ua: 'webkit'` and `ua: 'firefox'` are now platform-agnostic: a value the Linux and macOS builds
  disagree on is Unknown (`U_LAYOUT_BROWSER`). Use `webkit-linux` / `webkit-macos` / `firefox-linux` /
  `firefox-macos` to get the previous (Linux) or the macOS values.
- **Lint recommended set (#109, #114).** `W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE` and `W_CSS_STYLE_ATTRIBUTE_DROPPED`
  join the adapter-core recommended rules, so `veriss-svelte` / `veriss-react` / `veriss-linaria` / `veriss-vue` may
  report new warnings on unchanged code.
- **Images that declare no size are errors.** `E_LAYOUT_IMAGE_SIZE_UNDECLARED` makes a page with such an image
  `violated` (it used to be `unknown` with `U_LAYOUT_IMAGE` when the file's size was not passed, or `verified` when the
  image sat alone in a fixed box). Declare the size (`width`/`height` attributes, or a definite width and an
  `aspect-ratio`). `E_LAYOUT_IMAGE_UNRESERVED` also makes a report `violated` while other parts are Unknown.
  A percentage width or height counts as declared only against a containing block whose size does not follow its
  content: `width: 100%; aspect-ratio: 16/9` inside an inline-block, a float, an auto grid column or a
  shrink-to-fit flex item is cyclic (0×0 before the file loads in Chromium, Firefox and WebKit) and is reported.
  It resolves in a flex item with a definite `flex-basis` (any `flex-grow`), a cell of a `table-layout: fixed`
  table of definite width, and a box whose height follows a definite width and an `aspect-ratio` (not with
  `flex-basis: content`). A content-keyword `min-`/`max-` size on the image itself (`max-width: max-content`) leaves
  that axis undeclared. A percentage height in a definite-height column flex container counts when the item's
  basis and size bounds are independent of the image. An unresolved automatic minimum and a percentage-width,
  fixed-layout table inside an auto-width inline-block give declaration Unknown (`U_LAYOUT_IMAGE`).
- **Dimension attributes are read by HTML's rules.** `width`/`height` attributes are parsed as dimension values:
  `400px`, `400.5` and `40%` are valid (a percentage one is laid out as a CSS percentage); `auto`, `""` or `x` are
  invalid and give no size hint and no ratio (`"dynamic"` too). They used to count as declared, and a percentage one
  as a number. Adapters name the attributes they bind at run time in the reserved `data-veriss-dynamic` attribute.
- **Reset matrix and css-lint `--resets`.** A branch whose analysis has an Unknown diagnostic is undecided (never a
  branch where a finding is absent, and listed among the branches not decided) even when its status is `violated`.
- **Style attributes (#114).** A `style` attribute is parsed as the browser parses it. Braces, nested rules and
  at-rules inside it no longer leak into the cascade, so a page that relied on that (by accident) lays out
  differently.

### Added

- Declare component layout assumptions in `data-veriss` or `@veriss`. `host` describes the root's available width,
  `items` enumerates collection sizes, and `lines` with `max-length` bounds dynamic text. See the [component lint
  guide](docs/component-lint.md#作者が書く制約data-veriss-と-veriss) for adapter support and examples (#174–#180).
- `analyzeHTML(…, {checkDoctype: true})` checks the doctype of a full document. On a quirks-mode document,
  standard-mode geometry findings move to `quirksLayout` and the layout is Unknown (#192, #196).
- Declarative shadow trees and slot assignment are modeled where the tree is present. The experimental
  `experimental_plugin` option can declare custom elements that render their light DOM (#127, #141, #189).
- Opt-in rule overrides via `experimental_rules`, `--config`, and `--rule` (#194).
- `E_LAYOUT_IMAGE_SIZE_UNDECLARED` (error): an `img` (one in a `picture` too) or `video` that is rendered and declares
  neither both a width and a height nor one of them and an `aspect-ratio` (CSS, or the `width`/`height` attributes,
  which also give `aspect-ratio: auto w / h`). A declaration rule: it holds without the `images` option. An image
  that `E_LAYOUT_IMAGE_UNRESERVED` reports (known file, its load moves the layout) is not reported twice. It makes the
  page `violated` even where the layout under the image is Unknown (the `U_LAYOUT_IMAGE` diagnostic stays); read the
  Unknown diagnostics, not the status, to know whether the geometry was decided. Added to the adapter-core
  recommended rules. An image whose size is declared only by a value bound at run time (a dynamic attribute or
  style in the React, Vue and Svelte adapters) is Unknown (`U_LAYOUT_IMAGE` with `declaration: true`), neither a
  pass nor an error. Fallback content of `video`, `audio` and `object` is not checked; a `picture` source of a type
  not every browser decodes (`image/jxl`, an unknown type) is skipped for the declaration, so the `img` must declare
  its own size. Equal `min-`/`max-`
  sizes count as a declaration.
- `veriss/diff` and the `veriss diff <comparison.json>` CLI: the width intervals where a CSS change changes the layout
  of selected boxes, with reproducible witness widths and a check of candidate fixes (#98).
- `veriss/skeleton`, `veriss/skeleton/compact` and `applySkeleton` / `replace` in `veriss/runtime`: a
  framework-independent skeleton plan for an SPA outlet, generated from the static layout (#92, #93).
- `veriss/runtime` `observeLayoutShifts()` and `assertBudget()`; `extractCriticalCSS(html, {css, explain: true})`
  returns each kept rule's source position, enclosing at-rules and box paths (#89).
- `analyzeInlineSVG` in `veriss/html` (also `analyzeHTML(…, {inlineSVG})`): paint bounds against the viewBox or given
  rectangles (`E_SVG_BOUNDS` / `U_SVG_BOUNDS`), accessible names (`E_A11Y_SVG_NAME`) and Tab stops in hidden SVG
  (`E_A11Y_SVG_HIDDEN_FOCUS`) (#96).
- UA profiles `webkit-linux`, `webkit-macos`, `firefox-linux`, `firefox-macos`, accepted by `--ua`, `--resets`,
  `analyzeResetMatrix` and `--suggest-reset` (#81).
- `veriss-vue` is available on npm with a CLI, `examples/vue`, `examples/vue-app`, and an adoption guide (#87).
- `--page-css` can be given more than once (#88).
- New findings: `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH`, `U_LAYOUT_ABSOLUTE_OVERHANG` (#99), `U_A11Y_ORDER` (#80),
  `U_LAYOUT_ROUNDING` (a shortfall within 1/16px that the browsers' layout rounding may not draw; #83).
- `veriss/motion` `createMotionTrack(initial, steps)`: a renderer- and clock-independent numeric track (tweens,
  holds, jumps and steps in sequence; value, segment name and end state at an absolute time; reverse seeking), with
  TypeScript types (#115).
- `measureText` returns `firefox: {width, bound}` and text contracts carry `engines.firefox`, so `ua: 'firefox'`
  (and `firefox-linux` / `firefox-macos`) use Firefox's text width. A measured contract with no Firefox width (CJK,
  or resolved by an older version) is `U_LAYOUT_BROWSER` under `ua: 'firefox'`; default, Chromium and WebKit
  analyses are unchanged (#110).
- An iframe is a covered side in the occlusion checks: `U_A11Y_FRAME_OCCLUDED` and `U_A11Y_FRAME_INVISIBLE_BLOCKER`
  (with `frame: true`) for a cover over a visible, non-inert iframe, including one inside an `overflow: hidden` box
  (#103).
- `W_LAYOUT_PERCENT_IMAGE_BROWSER_DEPENDENT` (F140): a percentage-sized `<img>` in a shrink-to-fit flex or grid
  container, where WebKit differs from Chromium and Firefox (#108).
- `W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE`: an absolute box whose containing block is outside the scroll container that
  holds it, so it does not scroll with its row. In the lint recommended set (#109).
- `W_CSS_STYLE_ATTRIBUTE_DROPPED`: a declaration the browser drops from a `style` attribute. In the lint recommended
  set (#114).
- `clickLook: true` on `E_A11Y_OCCLUDED` / `E_A11Y_INVISIBLE_BLOCKER` findings whose target is a `cursor: pointer`
  box with no role or focus (#99).

### Changed

- Inline boxes on the same line account for collapsed inter-box spaces and wrap with a baseline for each line.
  Measured paragraphs also handle nested inline spans and small, measured inline-block icons. Browser-dependent
  baselines and rectangles for split inline fragments remain undecided (#144, #145, #164–#166).
- The shared work budget accounts for every profile and re-layout. Indexed exact attribute selectors avoid
  repeated style matching on long lists. The Japanese admin-list benchmark now decides the 96-row case that
  previously exceeded the budget (#56).
- More layouts are decided for implicit grid columns, empty blocks with collapsing margins, fixed and automatic tables,
  and absolute boxes in block flow (#136, #151–#153, #184–#187, #191, #193, #195).
- Text measurement now accounts for kerning at line breaks and supports more cases of `line-break: strict`,
  `text-rendering`, `font-synthesis`, em letter spacing, and `text-autospace` (#150, #154–#156, #158, #162).
- An absolute box's overhang is judged by its consequences against the nearest clipping ancestor (see Migration
  notes). `E_LAYOUT_ABSOLUTE_CLIPPED` is also reported when an ancestor of the containing block clips the box; the
  findings name `container` and `containingBlock` (#99).
- `cursor: pointer` boxes are occlusion targets like controls (#99).
- `E_LAYOUT_TEXT_COLLISION` follows paint order and glyph extents; occlusions are exempted with `reason: occlusion`
  (#99).
- `E_A11Y_TEXT_SPACING` reports only where the SC 1.4.12 overrides newly cut a text that fits at normal spacing (#99).
- A frame that is itself the covering layer of a click trap gives `U_A11Y_CLICK_TRAP` instead of
  `E_A11Y_CLICK_TRAP` (#99).
- An unmodeled declaration that loses the cascade no longer makes the layout Unknown (#99).
- `html, body { height: 100% }` with a longer page is the page scroll, not `E_LAYOUT_TRACKS` / a protrusion (#99).
- `E_LAYOUT_IMAGE_UNRESERVED` is not reported for an image alone in a box whose size does not follow it (#99).
- `ua: 'webkit'` / `ua: 'firefox'` are platform-agnostic (#81).
- `aspect-ratio` on a non-replaced inline box is `W_LAYOUT_DECLARATION_INERT` (#83).
- Paint-only Unknowns for `clip-path` / `clip`: `U_A11Y_CLIPPED` and `U_LAYOUT_TEXT_CLIPPED` (original code in `was`)
  replace whole-box Unknowns. `contain: layout | paint | content` is modeled, `clip: rect(auto, auto, auto, auto)`
  clips nothing, and `::-webkit-scrollbar` is sized: each scrollbar profile is also analysed as
  `<name>+webkit-scrollbar` (#106).
- The root's `overflow-y: auto` scrollbar narrows the page only where it shows. A page whose scrollbar showing is
  undecided is `U_LAYOUT_SCROLLBAR`; the over-approximate `W_LAYOUT_VW_SCROLLBAR` on a page that fits is gone (#102).
- Content-based automatic minimum for flex items with a px or `%` width: former `U_LAYOUT_FLEX` rows are decided (a
  nowrap label row overflowing the page becomes `violated`), as are `overflow: hidden` items with `width: auto`
  (#105).
- More layouts decided: text-aligned lone inline-level boxes, `fit-content` with px `min-width` / `max-width`, a px
  `flex-basis` with a px `width` (#112), and an image alone in a link (`a` / `span`) on its block's line, the banner
  pattern, with more auto and `%` heights decided for a lone replaced element (#118).
- `style` attributes are parsed as the browser parses them; CSS-mistake notes from an attribute are reported with the
  selector `.a [style]`, `style="dynamic"` is static text, and simple `fill` / `stroke` styles on SVG shapes are read
  (#114).
- An out-of-flow child's endings are deduplicated. This fixes the slowdown #99 introduced on pages with absolute
  scroll containers (a real-world page: ~250 s → ~7 s; ~25 s before #99); findings are unchanged apart from exact
  duplicate rows (#116).

### Fixed

- Component lint output: Linaria scope findings carry their line; classless elements are named `tag@path`; the line
  fallback skips comments; bare type selectors in `--page-css` are not `W_CSS_SELECTOR_UNMATCHED`; no `W_A11Y_ORDER`
  between zero-size siblings; block-flow shrink-to-fit wording (#80).
- Safe-subset fuzz findings in grid alignment with `max-width`, auto margins with padding and border, column flex with
  `min-height: 0`, and a WebKit-only absolute placement in a stretched flex container (#82).
- Vue: a class on a child component's tag is kept on its boundary; `E_SCOPE_*` on the rule's line; `<style
  lang="scss">` is `U_VUE_STYLE_LANG`; `W_LAYOUT_ROOT_FONT_FIXED` judges the font-size as written (#87).
- Svelte: ambiguous layout contracts with two focusable boxes and a layout-changing `:focus-visible`; literal-union
  props that are only compared; a scoped selector aimed into a child component is reported (#88).
- Critical CSS keeps SVG paint references, `:has()`-dependent backgrounds, empty cascade layers, and shadows /
  outlines / filters that reach the first view from below it (#90, #91).
- A flex item's `min-width` wins over a smaller `max-width` in §9.7 clamping (#101).
- No false `E_LAYOUT_PROTRUSION` on body and its children under a classic scrollbar profile when the root scrollbar
  does not show (#102).
- Earlier in-flow text paints over a later block's background (CSS 2 Appendix E): fewer `E_A11Y_TEXT_OBSCURED` /
  `_START_OBSCURED` / `_LINE_OBSCURED` / `E_A11Y_FOCUS_OBSCURED`, and a later flex item over earlier text is an
  occlusion, not `E_LAYOUT_TEXT_COLLISION` (#104).
- `E_A11Y_SCROLL_END_COVERED`, the text Unknown of `U_A11Y_SCROLLED_COVER` and `W_A11Y_INERT_SHOWN` are judged against
  the content they hide: fewer false positives, and `W_A11Y_INERT_SHOWN` is reported in one new case (#111).

### Not in the packages

Pages demos and catalog (#93, #94, #95, #97, #100, #107, #113, #115), CI and the fuzz dashboard (#83, #84, #85, #86,
#119, #120), the Svelte app example (#88), and the Lean reference for L1 stage 2 (#101). The safe-subset fuzz harness
now removes box edges from its grid-area probes and recognizes measured text overflow within the geometry tolerance.

## 0.1.2 — 2026-11-28

`veriss`, `veriss-adapter-core`, `veriss-react`, `veriss-svelte` and `veriss-linaria` at 0.1.2 (the checkers' first
npm version), with internal peer ranges `^0.1.2`. Since 0.1.1: the checker packages and their CLI (#70), compile
errors as findings (#75), content-model rules and `--profile strict` (#72), the UA × reset matrix and `--resets`
(#73, #77), faster `data-text-max-length` (#74), the adoption guide and examples (#71, #76).

## 0.1.1 — 2026-11-28

F131 reads a `var()` shorthand as written (#65); negative px inline margins on blocks in block flow (#67, #58); the
img width/height attribute ratio is trusted only under `trustImageAttributes` (#68, #55).

## 0.1.0 — 2026-11-27

First npm release, as the unscoped `veriss` under the MIT license.
