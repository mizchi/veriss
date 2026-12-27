# veriss-playwright

Analyse a page with `veriss` after its scripts ran: the DOM a framework rendered and the rules CSS-in-JS
inserted through the CSSOM. The page is read once (a snapshot) and analysed statically, over the whole viewport range,
the same as `analyzeHTML`.

```js
import {chromium} from 'playwright';
import {analyzePage, snapshotPage} from 'veriss-playwright';

const page = await (await chromium.launch()).newPage();
await page.goto('http://localhost:5173/');            // or page.setContent(html)
await page.waitForSelector('#app > *');               // wait for what "initialized" means for the page
const report = await analyzePage(page, {name: 'Page', viewport: {min: 320, max: 1440, height: {min: 600, max: 900}}, accessibility: true, integrity: true});
report.status;                                        // verified | violated | unknown
const {html, css, sheets} = await snapshotPage(page); // the input, e.g. for tools/blocker-weights.mjs
```

`analyzePage` returns the core's report (as `analyzeHTML`), where any text without a size contract is Unknown.
`checkPage(page, options)` runs the component checkers' check (`veriss-adapter-core`'s `analyzeStates`, an optional
peer) with the body as the one state, so `assumeText`, `textMetrics` and `fonts` work as in `veriss-vue` and the others.
Text written directly in the body is a text box as an element's text is: its marker goes on the body's class.
Its result has `status`, `findings` and `unknowns`; the core's own Unknowns are in `states[0].report.diagnostics`.
[examples/styled-components-app](../../examples/styled-components-app/README.md) runs it on a styled-components page.

`analyzeLocator(locator, options)` analyses the one element a Playwright locator matches, as the page stands after
the test's interactions, so a part of the page is checked without a heading elsewhere leaving the whole report Unknown:

```js
await page.getByRole('button', {name: 'Rectangle'}).click();
const report = await analyzeLocator(page.locator('.host'), {name: 'Editor', viewport: {min: 320, max: 1280}});
```

The element's ancestors stay as they are in the page, so their padding, the widths they give it at every viewport
width, inherited values and custom properties are the page's (none of it is measured at the browser's current width).
An ancestor's other children are left out (each replaced by an empty `<template>`, so `:nth-child` counts what the
browser counted) only where they cannot change the element's inline size: the ancestor's parent is a horizontal,
single-column block container and lays the ancestor out as a block-level box, and the child is not a float. In a
flex or grid container, an inline context, multi-column or a vertical writing mode they stay. A selector that matches
otherwise once they are left out (`h1 + .host`) is Unknown, as in `analyzePage`. Only the inline axis is checked
(`viewport.height` and `block` are rejected): without the siblings the block positions are not the page's. A locator
matching no element, several elements, or an element in a shadow tree is rejected with the count.

`measure: true` (on `analyzePage` and `analyzeLocator`) measures in the browser what an Unknown names as missing,
and analyses again. The core marks such an Unknown with `needs: [{path, box, contract}]` (a text box without a
`minInlineSize` / `maxInlineSize`), so nothing is read from the message. A text element whose content is one text node
of ASCII words (no hyphen, slash, CJK or bracket inside a word, which break elsewhere than at spaces) with the default
wrapping and spacing, no `text-indent` and a font the contract can state, not under a transform
(other than a translation) or `zoom`, its own or an ancestor's, is measured with a `Range` over its text: the widest
word is its min-content width, its one line its max-content width (text the browser wrapped is not measured, as the
box's own width is the width it was given, not its content width). Each contract carries the font, with the whole
`font-family` list, and the wrapping it was measured with, so where the computed ones differ (a media query at other
widths, another state) the box stays Unknown. The contracts are given by the boxes' paths (`boxesByPath`); neither the
page nor the analysed tree is changed. A `::first-letter` or `::first-line` rule leaves every box unmeasured. The page
is snapshot again after measuring, and a DOM, a stylesheet, an image size or a problem of the snapshot that changed
meanwhile drops every measured value.

The report is the last analysis; `report.measurement` keeps the rest:

- `outcome`: `verified` (no measured value was needed), `violated` (a violation in the first or the last analysis),
  `observed-pass` (it passed only with values measured in this browser, with its fonts and this DOM state: not a
  static proof for another browser) or `unknown` (anything left unresolved). `report.status` stays the core's.
- `first` (the analysis before measuring), `supplied` (each measured contract, its box, path, the code it resolved and
  `source: 'range'`), `unresolved` (each need not measured, with the reason), `violations` (of both analyses, each
  once) and `conditions` (viewport, devicePixelRatio, font loading state, user agent).

A `<button>` is measured by its text too, in the browser's own control font where the CSS leaves it (`font.ua` in the
contract names the values that are the browser's; where the CSS sets them at another width, the box stays Unknown). Its
padding and border are taken from the `ua` option, Chromium's by default: measuring in Firefox or WebKit, pass `ua`
(`'firefox-macos'`, `'webkit-linux'`, …). Without it, a result that the measuring browser's own values would change is
dropped, and `unresolved` says so. A font that is not the browser's known default for a control (set by a hover, or by
the user's settings) is not taken for it.

A text-like or range `<input>` and a `<textarea>` whose CSS sets no width are measured as a whole box
(`supplied[].control`, `source: 'box'`), where the layout shows them at their default width: in block flow, or in a flex
row where the field does not grow and is not shrunk (`flex: none`, or an `<input>` without `min-width`), or where its
container does not stretch it. An `<input>` with `flex: 1` and no `min-width` is wider on the screen than the width it
cannot shrink below, so a copy with its computed style is laid out in an empty page of the same browser, in a context
that is closed again (`source: 'copy'`); the page itself is not touched. A web font, a datalist, a date or time field,
a right-to-left field or a rule for a part of the control (`::-webkit-inner-spin-button`) is not copied, nor is
anything in a persistent context. Elsewhere (a `max-width`, a grid that stretches it, a running transition, a
hover or focus that the CSS styles) `unresolved` says why. The measured width is used only at the widths where every
value of the field's style that may decide it is the same; an `em` or `%` font size, padding or border is not known to
be the same and stays Unknown. As for a button, pass `ua` when measuring in Firefox or WebKit.

Nothing is measured where a media or container query sets something the analysis does not follow and the width may
depend on: `font-optical-sizing` on the element or above it, and a `border-radius`, a border style or a
`background-clip` on a field (WebKit drops the native look and its padding).

The default width of a `<select>`, of a colour, file, checkbox or radio input, and of a field with a `size`, `cols` or
`rows` attribute is not measured: it stays in the Unknowns. (A `<select>` or a colour input to which the CSS gives a
width needs no measuring.)

What the snapshot takes, all in one task (no await in between, so the CSS and the HTML are of one moment):

- Stylesheets in cascade order (`<style>`, `<link>`, then `document.adoptedStyleSheets`), a `media` attribute as
  `@media`. An `@import` target is inlined where it stands, inside its `supports`, `media` and `layer` conditions. A sheet whose rules equal what its own text parses to is passed as that text, so declarations the browser
  rejected are still reported as CSS mistakes. A sheet a script changed is passed as the CSSOM's serialization
  (`sheets[i].text === 'cssom'`): the rejected declarations of that sheet are gone and are not reported.
- The document as HTML, with the current value of text fields and `checked` written back as attributes. A select's
  choice is written back (`selected`) only when it differs from what the markup alone gives, so `:default` keeps
  matching what it did. A written-back `checked` or `selected` that changes what a selector matches is Unknown (below).
- Loaded images' natural sizes (`images`, by the `src` as written), passed to the analysis after the caller's
  `options.images`, up to 1024. Only an img with a plain `src`: through `srcset` or `picture` the browser divides the
  size by the candidate's density. A `src` read at two sizes, and an image past the bound, is Unknown (below).
  The head's elements other than `meta` and `title` are left out. In the body, `script`, `style`, `link`, `noscript`
  and `template` are each replaced by an empty `<template>`, so `:nth-child` and the sibling combinators count what the
  browser counted (as `tools/corpus/capture.mjs` and vlmkit's veriss bridge do).

Unknown (`U_ADAPTER_PAGE`):

- A stylesheet the page cannot read (another origin without CORS)
- An open shadow root (closed ones cannot be seen from the page and are not detected)
- The top layer: a modal dialog, an open popover, a full-screen element
- A file input holding files
- A loaded image whose natural size is not passed: one past the images option's bound of 1024, or a `src` read at
  two sizes. With its size fixed by the CSS, the analysis would otherwise not notice the missing file and would skip
  the ratio check
- A page in quirks or limited-quirks mode (the analysis assumes standards mode)
- A `script`, `style`, … in the body that the page's CSS renders (`script { display: block }`)
- A selector whose matches differ between the page and the snapshot: every selector is matched in the page and in the
  snapshot (as its document's root), so the replacements (`script + .a`) and the written-back form state
  (`input[value=typed]`) are both caught. `:hover`, `:focus`, `:target` and the like are taken as matching on both sides
  (the analysis takes those states itself); pseudo-elements count as their element.

`tools/corpus/capture.mjs` takes its snapshots with `snapshotPage`. On the 31 vlmkit pages it gives the same css and
images as the earlier CDP capture (`CSS.getStyleSheetText`), and the same html but for one page whose module scripts
now run (it is served over http; a `file:` page is an opaque origin whose stylesheets the page cannot read).

Checks: `test/page.test.mjs` and `test/contracts.test.mjs`, in every installed engine (Chromium, Firefox, WebKit). In CI it runs in the e2e job's
Playwright container, one engine per job (`VERISS_PLAYWRIGHT_ENGINES`; an engine that fails to launch fails the run).

## Testing the widths around a violation

A violated interval's ends are where a browser test is worth running: `witnessWidths(report)` (from `veriss/widths`,
re-exported here) lists the integer widths on both sides of each end, and `testWidths` sets each one up and measures it.

```js
import {analyzeHTML} from 'veriss/html';
import {testWidths, witnessWidths} from 'veriss-playwright';

const report = analyzeHTML(html, {css, viewport: {min: 320, max: 1280}, hostInset: 40});
const plan = witnessWidths(report);          // E_LAYOUT_ITEM_SIZE on [320, 680): widths 320, 321, 679, 680, 681
const run = await testWidths(page, plan, {
  setup: async page => { await page.goto(url); await page.click('#add'); },   // again at every width
  measure: async page => {
    const overflow = await page.evaluate(() => { /* how far #editor passes its parent's content box */ });
    return {violated: overflow > 0, overflow};
  },
});
run.status;                                  // consistent | mismatch | incomplete
run.mismatches;                              // each with its width, prediction, observation and diagnostics
```

- Each `plan.widths[i]` has `width`, `predicted` (`violated`, `clear` or `unknown`) and `reasons`: every
  diagnostic that needed the width (its index in `report.diagnostics`, code, box, path), its interval, whether the width
  is `inside` it, and which `bounds` it is next to (`end`, exact `at`, `inclusive`, and `edge` when the end is the
  analysed range's own, so the violation may go on past it). A width two diagnostics need is listed once with both.
- Widths outside the analysed range are left out. An interval that holds no integer width (`[400.1, 400.2]`, or a single
  fractional width) goes to `plan.exact` with its exact counterexample (`viewportExact`): no rounded width is offered as
  reproducing it, and the widths around it are `clear`.
- `predicted` is over the selected diagnostics (`select`, default every error with a range): `unknown` where an
  Unknown diagnostic covers the width, never `clear`.
- With a height range in the report, the plan is for one height (`witnessWidths(report, {height})`, default the range's
  least integer) and each interval is the diagnostic's region at that height. A diagnostic that holds at other heights
  only is in `plan.exact` (`other-height`). `testWidths` uses the plan's height.
- At each width `testWidths` sets the viewport, then calls `setup(page, at)` and `measure(page, at)` (`at` has the
  width, height, prediction and reasons). Load the page in `setup`, so an app whose start-up DOM depends on the width is
  measured as it starts at that width. `measure` returns a boolean or `{violated, ...}` (kept as `observed`); a throw
  is kept as `observed.error`.
- `agrees` is null where the prediction is `unknown` or nothing was observed (`incomplete`). `consistent` is about
  the sampled widths only: it does not verify the widths between them, and the report keeps its status.

Checks: `test/widths.test.mjs` (every installed engine; #229's editor measures 1, 0 and 0px over at 679, 680 and
681px) and `packages/veriss/test/widths.test.mjs` (no browser).

## Contracts: conditions checked on the page as it stands

`analyzePage` checks what the CSS guarantees over a viewport range. Some conditions belong to one app and one state:
these two must not overlap, this button must be clickable after a shape was added. `checkContracts` checks such
conditions on the live page, after the caller's interaction, at its current viewport and scroll position.

```js
import {checkContracts, clickable, contains, noHorizontalScroll, noOverlap} from 'veriss-playwright';

await page.getByRole('button', {name: 'Rectangle'}).click();
const report = await checkContracts(page, [
  contains('.panel', '.color-picker'),
  noOverlap('.toolbar', '.panel'),                                    // a toolbar over the canvas is fine: pick the pairs
  clickable(page.getByRole('button', {name: 'Canvas', exact: true})),
  noHorizontalScroll('html'),
]);
report.status;                       // pass | fail | unknown
report.results[2].evidence.hit;      // {label: 'div.toolbar', isTarget: false, insideTarget: false}
```

A target is a CSS selector string (matched in the document with `querySelectorAll`, so not inside shadow roots) or
a Playwright Locator (which pierces open shadow roots). It must match exactly one element: none (`missing`), several
(`ambiguous`, with `matches`), an invalid selector, or a Locator into another frame makes that contract `unknown`
with `problems`. It never passes.

| Contract | Passes when | Evidence |
| --- | --- | --- |
| `contains(parent, child)` | the child's border box lies inside the parent's content box (inside its borders, padding and scrollbars) | `overflow` per edge in px, `edges`, both rects and the parent's `contentBox` |
| `noOverlap(a, b)` | the two border boxes share no area (touching edges is no overlap; an inline box broken over lines is its fragments) | both rects, the `intersection` (the largest shared area), `nested` when one contains the other |
| `clickable(target)` | the target is visible and enabled, its centre is in the viewport, and `elementFromPoint` there returns the target or a descendant (an icon in the button) | `visible`, `enabled` (`disabledBy`: `:disabled`, `aria-disabled`, `inert`), the `point`, `inViewport`, and the `hit` element |
| `noHorizontalScroll(target)` | `scrollWidth − clientWidth` is 0 | `scope`, `scrollWidth`, `clientWidth`, `overflow`, `overflowX` |

- `noOverlap` is about rectangles and `clickable` about hit testing, so they answer separately: a toolbar with
  `pointer-events: none` over a button fails `noOverlap` and leaves the button `clickable`.
- `noHorizontalScroll('html')` (the scrolling element) is the page: the root's scroll width against the viewport.
  Children that scroll on their own (`overflow-x: auto | scroll`) hold their overflow and do not count; they are listed
  in `scrollableChildren`. On any other element it is that element's own overflow. The page passing does not mean the
  layout fits: at 679px a 600px child in a parent with 20px padding (and 20px on the body) leaves the page without a
  scroll, and `contains` reports `overflow.right: 1`.
- `clickable` aims at the centre of the target's first box fragment, as Playwright's click does, and does not scroll:
  a centre outside the viewport fails at this scroll position.
- A rotated, skewed or 3D-transformed box (on the element or an ancestor) has a client rect that only bounds it:
  `contains` and `noOverlap` are `unknown` (`transformed`). For `contains` a scale or `zoom` is too, since the
  borders and padding read from the computed style are not scaled. A box with no layout box is `unknown` for them, and
  not visible (a failure) for `clickable`.

Nothing on the page changes: there is no click, scroll, focus or hover; hit testing is `document.elementFromPoint`.
All contracts are read in one `page.evaluate` (one moment); a Locator is resolved to its element just before.

The report and every result carry `basis: 'browser-observation'`, and `observedAt` gives the viewport, scroll position
and device pixel ratio. A pass holds for that state only: it is not the analysis's `verified` (which covers a
viewport range), and a failure is a violation seen in that state.

`test/contracts.test.mjs` puts each failing case next to its fix (the toolbar moved
away, the icon inside the button, 680px against 679px).
