# veriss

An experimental, framework-independent CSS verification library. It analyzes a
finite box tree and a complete author stylesheet without rendering a page or
executing application code. [Isle](https://github.com/mizchi/isle) is one user; the core has no dependency
on the Isle compiler, its syntax, or a browser renderer.

```sh
npm install veriss
```

For an unreleased commit, depend on it from git (pnpm), pinned to a commit:

```json
{ "dependencies": { "veriss": "github:mizchi/veriss#<commit>&path:packages/veriss" } }
```

Only `dist/` ships, and a git dependency builds it when it is installed: pnpm runs that build once the consumer's
`pnpm-workspace.yaml` allows it. pnpm 12 wants the commit in the key (its `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` message
prints the exact one), so it changes with the pinned commit:

```yaml
allowBuilds:
  'veriss@<the git URL in the message>#<commit>&path:packages/veriss': true
```

The built text-metrics module (`text-metrics/_build/.../font_ffi.js`) is committed, so a consumer needs no MoonBit toolchain.

## Compare two stylesheets

`veriss diff comparison.json` or `diffLayout` from `veriss/diff` compares selected IDs over a continuous width range at a fixed height. It reports exact layout-change intervals, reproducible widths, and the fit of each proposed fix. [Manifest, limits and VRT capture](https://github.com/mizchi/veriss/blob/main/docs/layout-diff.md)

## Browser widths for a violation

`witnessWidths(report)` from `veriss/widths` lists the integer viewport widths on both sides of each end of each violated interval in `report.diagnostics`, inside the analysed range, with the diagnostics that needed each width and whether it is inside their interval. An interval with no integer width keeps its exact counterexample instead of a rounded width. `testWidths` in [veriss-playwright](https://github.com/mizchi/veriss/tree/main/packages/playwright-adapter#testing-the-widths-around-a-violation) runs the plan in a browser.

## Summarise a component for its parents

`inferSummary(analysis, {component, file, source, css})` from `veriss/component-summary` turns a component's own analysis
(an adapter's `{states: [{choices, report}], unknowns, host}` or a list of reports) into the host widths, the inline size a
parent allocates to its root, where every state fits (`host.verified`), where one overflows (`host.violated`, with the
check's code, box and the state's choices) and where the analysis is Unknown (`host.unknown`). Ends are exact rationals
(`minExact: '500/3'`). The viewport's widths stand for the host's only when the adapter placed the root by a host range
or `css` shows the CSS reads no viewport; otherwise every width is Unknown. `root.fills` says whether the root's border
box is the allocated width, and `fingerprint` hashes the inputs.

A parent is checked against the summaries of its children with `checkChildren(report, children)`: each child's tag is
put in the parent's markup as `childPlaceholder(name, index, line).html` (a box that fills what it is given and has no
size of its own), and the width the parent gives it over every viewport range is checked against the summary:
`E_LAYOUT_CHILD_HOST` where the child overflows (with the counterexample viewport, the width given and the child's reason
in `via`), `U_LAYOUT_CHILD_HOST` where the summary is Unknown or did not look, and `U_LAYOUT_CHILD_SIZE` where the parent
asks for the child's own width or height. The summary's `accessibility` (the child's accessibility findings, by width) is checked at the same width, on the
child's tag: a contrast or target-size violation with the child's code, any other violation as `U_A11Y_CHILD`, as it may
depend on where the child is placed; a parent that covers or clips the
tag, or puts it over another background or color than its contrast was judged against (`root.paint`), is
`U_A11Y_CHILD`. The report lists the summaries it used in `dependencies`.

Where a component renders its children, `slotPlaceholder(index, line).html` stands for them (a box with no size of its
own), and `checkSlots(report, slots)` reads it: an info `OBLIGATION` with the width the children get (the summary
carries it in `slots[].inline`, a function of the host width), or `U_LAYOUT_SLOT_SIZE` where that width depends on what
is passed. A child given `content` (the summary of the markup its parent passes) in `checkChildren` has that markup
checked at the width of its slot, with the slot in `via`. [ADR 0031](https://github.com/mizchi/veriss/blob/main/docs/adr/0031-component-summary.md)

## Sample animation tracks

`veriss/motion` provides a pure numeric timeline for a renderer or test to seek. Steps run in sequence. Omit `to` to hold the previous value. Sample several tracks at the same time to overlap them, or offset the time to stagger repeated elements.

```js
import {createMotionTrack} from 'veriss/motion';

const reveal = createMotionTrack(0, [
  {duration: 120, tag: 'waiting'},
  {duration: 400, to: 1, easing: 'smoothstep', tag: 'opening'},
  {duration: 160, tag: 'open'},
  {duration: 240, to: 0, tag: 'closing'},
]);
const first = reveal.sample(320);       // {value: 0.5, tag: 'opening', done: false}
const second = reveal.sample(320 - 80); // same sequence, 80 ms later
```

Times use the caller's unit. A track exposes its total `duration` and read-only `segments`. At a boundary the next segment starts. A zero-duration step sets its target immediately. Times before zero sample the first frame, and times at or after the end return the final value with `done: true` and `tag: null`. Easing options are `linear`, `smoothstep` and `step-end`. The caller selects the clock, reduced-motion behavior and rendering properties. Use layout checks or runtime observations to verify that rendered changes stay within a CLS budget.

[Signal Atlas](https://mizchi.github.io/veriss/examples/signal/patterns/#object) samples overlapping frequency and gain tracks. [Night Dispatch](https://mizchi.github.io/veriss/examples/press/) samples the same representation in timetable minutes to move or hold a parcel.

## Verify static HTML

```js
import {analyzeHTML} from 'veriss/html';
import {verifyLayoutReport} from 'veriss/z3/node';

const report = analyzeHTML(
  '<main class="row">' + '<div class="cell"></div>'.repeat(4) + '</main>',
  {
    name: 'Four',
    css: `
      * { box-sizing: border-box; }
      .row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .cell { min-width: 40px; }
    `,
    viewport: {min: 160, max: 1200},
  },
);

console.log(report.status); // verified
const proof = await verifyLayoutReport(report);
if (proof.status !== 'verified') throw new Error(JSON.stringify(proof));
```

The HTML adapter accepts one fragment root, a `<body>`, or a whole document (`<html>`).
A fragment is checked as the content of a document's body with no margin, under the UA's
`html` (overflow visible): its root takes the viewport's width, and, where the `scrollbars`
option declares the platform's scrollbar, a root taller than the viewport is the page scroll
(`pageScroll.overflows`; a classic scrollbar, which narrows the page, makes it Unknown as for
a long document), not an overflow of the root, as in a browser. Without `scrollbars` the root
is still held to the viewport's height (`E_LAYOUT_ITEM_SIZE`), as before. The stylesheet's `html`/`body`
rules are not applied to a fragment (the report's `assumptions` names them); pass the whole
document to apply them. A box tree passed to `analyzeLayout` keeps the component contract: its
root must fit the host (the viewport less `hostInset`/`hostBlockInset`), unless the root sets
`pageContent: true`.

A whole document is laid out in standards mode, with or without a doctype. When the HTML is the
document as it is served (a crawled page, an iframe's source), pass `checkDoctype: true`: a document
with no doctype, or a doctype other than `<!doctype html>`, is rendered in quirks (or limited-quirks)
mode, which is not modeled, and is reported as `E_HTML_QUIRKS_MODE` (a declaration violation: the
report is `violated`, its other findings kept). Its layout findings (`E_LAYOUT_*`, `W_LAYOUT_*`,
`U_LAYOUT_*`, and `W_CSS_UNITLESS_LENGTH`) were computed in standards mode, so they are not
reported as findings: they move to `quirksLayout`, and one Unknown, `U_HTML_QUIRKS_LAYOUT`, says how
many moved. `E_LAYOUT_IMAGE_SIZE_UNDECLARED` is judged on the declarations and stays, unless the missing
height is a percentage and the width is declared or follows from a ratio (quirks mode resolves the
height; the finding has `percentHeight: true`). A body or fragment root is not checked.

Unsupported rendering attributes,
foreign/replaced elements, and parse recovery produce `unknown`. `style` attributes
are part of the cascade: each one is parsed as a declaration list, the way the browser
parses it, and applies to its element only, above every selector and layer and below an
`!important` it does not match (its own `!important` beats the sheet's). Custom properties
set in a style attribute reach the sheet's `var()`. What the browser drops from a style
attribute (a rule, an at-rule, a stray `}`, an invalid value) is dropped and reported as
a warning (`W_CSS_STYLE_ATTRIBUTE_DROPPED`, or the declaration's CSS-mistake warning).
Pass the page's stylesheets as `css`; inline `style` attributes can stay in the markup.

Images: pass the natural size of each image file as `images: {'/logo.png': {width: 120, height: 30}}`.
An `img`'s `width`/`height` attributes reserve a ratio only until its file loads, so an `img` whose size
depends on that ratio (`height: auto`, or a width taken from its height) and whose file is not in `images`
is `unknown` (`U_LAYOUT_IMAGE`). `trustImageAttributes: true` takes the attributes as the file's size
instead: the layout before the files load is checked, and the report's `assumptions` say so.
Whatever `images` says, a rendered `img` or `video` that declares neither both a width and a height nor one of them
and an `aspect-ratio` (CSS, or its `width`/`height` attributes) is the error `E_LAYOUT_IMAGE_SIZE_UNDECLARED`. That
makes the report `violated` even where the layout below the image stays Unknown: read the `unknown` diagnostics, not
the status, to know whether the geometry was decided. A percentage size counts only against a containing block whose
size does not follow its content (inside an inline-block, a float or an auto grid column it is cyclic and reported);
`width`/`height` attributes are read by HTML's rules for dimension values (`auto` or `""` declares nothing); an image
declared only by a value bound at run time is Unknown (`U_LAYOUT_IMAGE`): adapters name such attributes in the reserved
`data-veriss-dynamic` attribute (`width="dynamic"` written in HTML is invalid, as in browsers).

### Plugins (experimental, unstable)

`experimental_plugin` passes what the markup cannot carry. **It is experimental: its name, shape and behavior may change
or go away in any release, without a deprecation period.** Pin a commit if you depend on it.

```js
analyzeHTML(html, {css, viewport, experimental_plugin: [{name: 'widgets', customElements: {'x-widget': 'light'}}]});
```

- `customElements: {tag: 'light'}`: the autonomous custom element renders its own children (it has no shadow root), so it
  is laid out as an element with no UA style: inline by default, otherwise what its CSS says (measured in Chromium,
  Firefox and WebKit: the same boxes as a span or a div). Without it a custom element is `U_LAYOUT_ELEMENT`, because the
  markup does not say what it renders. Saying `light` for an element whose script attaches a shadow root is wrong input.

## Supply a box tree from another tool

```js
import {analyzeLayout} from 'veriss';

const report = analyzeLayout(
  {tag: 'div', classes: ['message'], text: true},
  {
    name: 'Message',
    css: '* { box-sizing: border-box; }',
    viewport: {min: 320, max: 1200},
    boxes: {'.message': {minInlineSize: 240}},
  },
);
```

`boxes` maps a simple selector to a `LayoutBoxContract`: `minInlineSize`
(min-content width), `maxInlineSize` (trusted max-content width, one unbroken
line), `intrinsicBlockSize`, `wrap`, and the other keys in
`src/layout-contracts.ts` (its declarations ship in `dist/`).

Overflow policy: a box whose computed `overflow-x`/`overflow-y` is `auto` or
`scroll` lets its content scroll on that axis, so content larger than the box
there is not a violation (`hidden`/`clip` still are). An explicit
`overflow`/`overflowBlock: 'fit'` contract demands that the content fit anyway;
`scrollIntent: 'contract'` restores the older rule where only a contract waives
the obligation.

Trees are cloned before analysis. Cycles, shared nodes, invalid fields and
ambiguous paths are rejected. Adapters must faithfully describe the concrete
structure, text presence, class/id values, ancestors, and stylesheet cascade.
`name`, `owner`, and the historical report field `component` are opaque identifiers;
they do not require framework components. Framework props and state machines
belong to adapters. An adapter may enumerate finite structural cases and must
establish their coverage separately.

## What a result means

- `verified`: every modeled obligation holds throughout the supplied responsive
  domain, conditional on the report's assumptions.
- `violated`: a supported rule is forbidden by the profile, or a failing input
  region was found. Geometric failures include rational endpoints and a witness.
- `unknown`: the model is incomplete or unsupported. A strict build must reject
  both `violated` and `unknown`, and must also reject thrown input/limit errors.

Current scope includes Grid box geometry, a row/column flex subset (row wrapping, grow/shrink with minimum freezing, justify-content, main-axis auto margins and cross-axis alignment), Grid justify-content, `display: contents`, reset/cascade/custom properties,
supported media/container conditions, both axes, limited subgrid, exact declared
scrollbar profiles, and explicitly sized local absolute positioning. It checks
continuous regions, including boundaries and fractional widths. It does not
prove arbitrary CSS, font metrics, browser pixel rounding, ink overflow, CLS, or
contrast. `minInlineSize` / `minBlockSize` are **trusted sufficient content bounds**;
`maxInlineSize` is the **trusted max-content** width (the content on one
unbroken line, no smaller than `minInlineSize`); boxes that shrink-wrap their
content, such as automatic table columns and flex items with an auto basis,
need it. `wrap: 'one-line'` expects one line where CSS would allow wrapping.
`intrinsicBlockSize` is a **trusted exact** height or width-dependent height
profile. They are assumptions supplied by a caller, not facts verified from text.

ContractIR, LayoutIR, and ObligationIR remain separate. Use `/contracts` for
`SafeGrid` / `PositionedGrid` contracts and `/contracts/node` for Node Z3 helpers.
The `component` field in a ContractIR is a named verification unit, using the
existing uppercase identifier convention. Geometry is extracted independently of
these contracts, then checked for coverage and conformance.

## Integrity rules (opt-in)

`integrity: true` (or `{targetSize, protrusion: 'all' | 'painted'}`) adds static counterparts of the box-model
rules of `vlmkit check integrity`, decided over the whole viewport domain:
page overflow, container protrusion, text-box collision and interactive target
size are errors; content cut by `overflow: hidden/clip` and nested scrolling are
warnings in `report.integrity.warnings`. Each finding carries the vlmkit `rule`.
`protrusion: 'painted'` only judges parents with a border or background, as
vlmkit does. Z3 confirms integrity findings like the other obligations.

## Accessibility rules (opt-in)

`accessibility: true` (or `{contrast: 'AA' | 'AAA'}`) combines DOM facts on the
box tree (`named`, `labelledBy`, `references`, `ariaHidden`, `focusable`,
`tabIndex`; the HTML adapter derives them from attributes) with the cascade
(`display`, `visibility`, `pointer-events`, colors, `opacity`) and the proved
geometry: accessible names, text contrast, occluded and overlapping targets,
focusable content under aria-hidden, headings, nested interactive elements,
duplicate ids and dangling references, image alt, form labels (a label names
its field only where its text renders), dangling label[for], links in text told apart only by color, aria-labels that omit the visible
text (label-in-name; boxes carry `textContent`, `ariaLabel`, `href`),
WAI-ARIA required context/states/attribute names/values, presentation
conflicts, empty th, input buttons without value, autocomplete tokens, scope,
html lang, main content hidden in one orientation (`orientation` media
queries are supported), focus without a visible indicator and hover/focus
contrast (paint-only `:hover`/`:focus` rules are supported; state rules that
change layout stay Unknown), user preferences as paint-only states
(`prefers-color-scheme: dark` contrast is checked too; long animations that
`prefers-reduced-motion: reduce` does not stop), pointer cursors on
non-interactive elements, lists without markers (WebKit drops their role),
marquee, dl structure, duplicate accesskeys, `ismap`, aria-hidden body, image
inputs without alt, in-page links to missing or unrendered targets, pages without main, text that clips at line-height 1.5 or with
letter/word spacing, iframes without title, videos without captions, tables whose headers do not render
and dangling td headers, list structure, unknown roles, widget roles that cannot
take focus, focusable scroll regions, reflow at
320px, obscured focus, zero-size focus, pointer-disabled targets and SC 2.5.8
target size (with the 24px-circle spacing exception, decided exactly for
constant or single-axis offsets and between inner and outer polygons
otherwise; `a11y-equivalent` in `data-veriss` exempts it where the referenced control
renders and passes, `a11y-essential` records a stated exemption, and
`targetLevel: 'AAA'` requires 44px without the spacing exception) are errors;
visual order, positive tabindex, multiple main landmarks and text below 12px
are warnings (`report.accessibility.warnings`). Contrast follows ADR-0007: no
implicit black-on-white, and images, opacity or undeclared colors are Unknown.

`accessibility: {document: 'embedded'}` says the root is the document of an embedded frame (a widget, a player, an
ad slot) rather than a page: the page-level structure rules — an h1 (`W_A11Y_PAGE_H1`), a main landmark
(`W_A11Y_NO_MAIN`), content inside landmarks (`W_A11Y_REGION`) and a skip link (`W_A11Y_BYPASS`) — are left to the
page that embeds it. Every other rule, `lang` (`E_A11Y_HTML_LANG`) included, is judged as for a page.

## Explain a counterexample

Geometric findings carry `explanation: {version: 1, available, required}`.
Each side lists the cascade winners that produced it (file, line, selector,
layer, specified value and enclosing `@media`/`@container` conditions), the
declarations they overrode, and matching declarations whose conditions are
false in the failing region (`dormant`). `available` follows the parent's
tracks, gaps and the item's placement up to a definite length or the viewport;
`required` cites the box's own sizing. Trusted caller bounds appear as
`{kind: 'contract', trusted: true}`. Explanations are attached after the
geometry is decided and never change the status, regions or proof.

## Turning rules off (experimental, unstable)

> **Experimental.** `experimental_rules` and the CLI's `--rule` / `--config` may change shape or be removed in any
> release, without a deprecation period.

A rule that is noise for a body of pages can be turned off by its code:

```js
analyzeHTML(html, {name: 'Page', css, viewport, experimental_rules: {W_LAYOUT_DECLARATION_INERT: 'off'}});
```

A finding of a rule that is off is not dropped: it moves to `report.suppressed` (each row names the list it came
from, such as `diagnostics` or `accessibility.warnings`), and `status` / `ok` are decided without it. Only error
(`E_`) and warning (`W_`) rules can be turned off, and only to `'off'`: an Unknown (`U_`) or an assumption means
something was not checked, and turning it off would read as passing.

The component linters (`veriss-svelte`, `veriss-vue`, `veriss-linaria`) take `--rule CODE=off` (repeatable) and
`--config <file>`: `{experimental_rules: {CODE: 'off'}}` from a `.json` file or the default export of a module
(`veriss.config.mjs`, or `veriss.config.ts` on Node 24 with type stripping). The text output counts what was
suppressed; the JSON keeps those findings with `severity: 'suppressed'` and the severity they had in `suppressed`.

## Derive text sizes from a font

`/text/node` measures text with [mizchi/font](https://github.com/mizchi/font)
0.8.0 (OpenType shaping, MoonBit compiled to JS, build-time only) and resolves
`{text}` box contracts into size contracts:

```js
import {loadTextMetrics} from 'veriss/text/node';
const metrics = await loadTextMetrics({fonts: {'Noto Sans JP': {file: 'NotoSansJP.ttf'}}});
const font = {family: 'Noto Sans JP', size: 16, lineHeight: 24, weight: 400};
const report = analyzeLayout(tree, metrics.resolveOptions({
  ...options,
  boxes: {'.name': {text: {font, characters: '日本語ABC123', maxLength: 12}}},
}));
```

The bound is the shaped advance rounded up to 1/64 px plus 1/64 px (Chromium's
LayoutUnit). A character domain bounds every string of up to `maxLength`
characters by the widest character and the largest pair adjustment; findings
report `text.fitsUpTo`. The core checks that the computed CSS font equals the
measured one and otherwise reports Unknown. Only single-line (`nowrap`) text
is modeled for character domains; fixed `content` with `wrap: 'normal'` (or
`'anywhere'`) is resolved by a line-breaking model (a UAX #14 subset: spaces,
CJK ideographs/kana, Latin words, ASCII punctuation (Chromium's ASCII pair table),
fullwidth brackets and punctuation) into a line-count
profile over the content width (`intrinsicBlockSize`) and a min-content
`minInlineSize`. Fullwidth brackets and punctuation follow Chromium's line-start/
line-end rules; adjacent fullwidth punctuation (squeezed by text-spacing-trim)
is rejected, and widths where a trimmed line-final bracket changes the count
are Unknown. Lines are shaped per script run, as Chromium does, and in every
CJK content language (locl): counts that differ by language are Unknown. A
`text.lang` (e.g. `ja`) measures one language only; the core checks it against
the element's inherited `lang` attribute (box tree `lang`, `ancestors[].lang`).
Break rules are verified for en, ja and ko (Chinese differs).
Build the FFI with `just css-text-build`.

## Differential cascade oracle (development only)

`oracle/` builds [mizchi/css](https://github.com/mizchi/css), an independent
MoonBit CSS engine, to JS and compares the shared computed-value subset on a
deterministic corpus using mizchi/css 0.8.2, including flex properties. Any
difference fails; the cases that differed in 0.8.0/0.8.1 (all mizchi/css bugs,
fixed in 0.8.1/0.8.2) are kept as agreement regressions. It is not part of the package files. Run
`just css-oracle-check` from the repository root (MoonBit required).

## Compare layout transitions

`/transitions` extracts endpoint relations independently of a `noshift/1`
contract. `/transitions/node` verifies exact presence and border-rectangle
equality for explicitly matched targets:

```js
import {createNoShiftContract} from 'veriss/transitions';
import {verifyNoShift} from 'veriss/transitions/node';

const contract = createNoShiftContract({
  name: 'Load',
  targets: [{name: 'action', before: 'Page/1', after: 'Page/1'}],
});
const result = await verifyNoShift(beforeReport, afterReport, contract);
```

Input adapters can also attach `targets: ['action']` to a box tree and use
`before: {id: 'action', within: 'Page'}` / `after: {id: 'action', within: 'Page'}`.
These are semantic IDs, independent of HTML classes, DOM `id` attributes and
box-tree paths. Missing IDs violate presence; ambiguous or
`targetIdentity: 'unknown'` mappings remain Unknown. Adapters establish identity
and lifetime correspondence. The core knows no template-annotation syntax.

Reports must cover identical width/height and host domains, with one concrete
structural/platform case each. Targets must remain present, with equal
root-relative inline/block starts and border sizes everywhere in that domain.
Missing coordinate coverage, scroll/clip or subgrid frames, unequal environments,
unsupported CSS and solver failures produce `unknown`. A fixed outer box only
certifies that selected box. This endpoint relation does not prove intermediate
frames, text/paint stability or a browser CLS value. See the
[complete guide and runnable examples](https://github.com/mizchi/isle/blob/HEAD/docs/layout-transitions.md).

The root and `/html` entry points do not initialize Z3. `/z3`, `/contracts` and `/transitions`
accept an externally initialized Z3 API, including Wasm in a browser Worker.
`/z3/node`, `/contracts/node` and `/transitions/node` own solver startup and teardown. All verification
is tooling; no verifier or solver belongs in the application's UI runtime.

Run `just veriss-check` from the repository root. The
[responsive example](examples/responsive.mjs) checks a correct breakpoint and
finds a one-pixel failure interval in an incorrect one without a browser.

The adopted architecture and verification boundaries are described in
[静的UI検証の方針](https://github.com/mizchi/isle/blob/HEAD/docs/static-ui-verification.md).

## Critical CSS and runtime layout shifts

For first-view CSS, call `extractCriticalCSS(html, {css, explain: true})` from
`veriss/critical`. Its `criticalPath` links retained rules to CSS source lines
and model box paths. In browser tests, pass that trace to `observeLayoutShifts`
from `veriss/runtime` and call `assertBudget(0)` after rendering the transition.
A failed budget includes the shifted elements in the error's `cause`. Elements
named with `noshift` in `data-veriss` can link those observations to static shift diagnostics.
[Worked example](https://github.com/mizchi/veriss/blob/main/docs/critical-css.md)

## SPA route skeletons

Compile the final outlet HTML and its stylesheet with `generateSkeleton` from `veriss/skeleton`. Use `packSkeleton(plan)` to ship a compact JSON record across routes and synchronously restore it with `unpackSkeleton` from `veriss/skeleton/compact`. Apply the resulting geometry during the initial SPA render with `applySkeleton` from `veriss/runtime`. The returned handle atomically replaces the loading DOM when the route is ready. [Build and runtime example](https://github.com/mizchi/veriss/blob/main/docs/spa-skeleton.md)

## Inline SVG

`analyzeInlineSVG` checks each outer inline SVG in closed HTML against its own viewBox. Pass a rectangle in SVG user units to check a smaller drawing area. The outer viewport clip is deliberately excluded so that artwork cropped by the icon edge is reported.

```js
import { analyzeInlineSVG } from 'veriss/html';

const report = analyzeInlineSVG(
  '<svg viewBox="0 0 24 24" role="img" aria-label="Relay"><circle cx="12" cy="12" r="11" stroke="black" stroke-width="4"/></svg>',
  { bounds: { x: 0, y: 0, width: 24, height: 24 } },
);
// violated: E_SVG_BOUNDS, actual {x:-1, y:-1, width:26, height:26}
```

Use `analyzeHTML(html, {...layout, inlineSVG: true})` to include the rules in the layout report. `inlineSVG: {bounds}` specifies the same user-space rectangle for each image. The standalone API accepts the complete author stylesheet in `css`. Its report includes the SVG count, status and diagnostics with element paths. A document with zero inline SVGs has zero checks.

- Geometry covers rectangles, circles, ellipses, supported line caps, literal translations, filled linear triangles and axis-aligned rectangular paths. For quadratic/cubic paths the control hull can prove containment. A local user-space rectangular clip can bound ordinary shapes. Coordinates support up to three decimal places. Unmodeled transforms, stroked paths, effects, references and CSS that could change geometry produce `unknown`.
- An informative graphic needs a nonempty accessible name from `aria-labelledby`, `aria-label` or a direct SVG `title`. Hidden decorative graphics must not contain sequential keyboard stops. Plain presentational shapes are also recognized. Complex name sources, external/dynamic content and interactive descendants are outside this image contract. The check covers naming and hidden keyboard targets; contrast and other accessibility criteria use their own rules.
