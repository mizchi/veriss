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

Checks: `test/page.test.mjs`, in every installed engine (Chromium, Firefox, WebKit). In CI it runs in the e2e job's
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
