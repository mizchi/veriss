# veriss

[日本語](README.ja.md)

veriss checks CSS against the markup it styles without opening a browser. It reads HTML or a component's source,
expands the states the component can be in, and lays each state out over a whole range of viewport widths at once.
What it reports is the width range where something breaks, not a screenshot at one width.

```
src/broken/ProfileCard.vue:7  error    E_LAYOUT_ITEM_SIZE  .card requires 480px but receives 400px on inline axis at viewport 400px × 690px (also: 1 box inside it reaches past the viewport)
    fix: give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink
src/broken/ProductCard.vue:8  error    E_CSS_MODULE_CLASS  $style.titel: the CSS module has no class .titel, so the element gets no class from it
    fix: name a class the module defines (or add the rule to the module)
```

Those two lines are from `examples/vue`, where each broken component sits next to its fix. Besides layout (overflow,
tracks that cannot shrink, content shifting between states), veriss reports accessibility problems it can read from
the markup and the CSS (unlabelled fields, contrast, lists that lose their semantics) and CSS that the browser
silently ignores. Each check that reports a warning is measured in Chromium, Firefox and WebKit, and `e2e/` keeps
comparing it with them.

A report says `verified`, `violated` or `unknown`. veriss does not model all of CSS, and when it reaches something it
does not model, or browsers disagree, the answer is `unknown` with the reason. It never guesses a pass. In the
component checkers' output those reasons are the `info` lines.

[The rule catalog](https://mizchi.github.io/veriss/) (Japanese) lists the checks by role, says which are complete,
partial or Unknown, and shows an NG and an OK example of each.

## The safe subset, and the language it was meant to be

The name is short for verified stylesheet. For a UI written within the rules veriss supports as safe, it checks a
formal model of the layout and verifies that the UI does not break over the width range.
[docs/safe-subset.md](docs/safe-subset.md) (Japanese) says how to write CSS within those rules.

The original plan was a stylesheet generator in the spirit of AltCSS: a safe-subset layout language invented from
scratch, with the stylesheet generated from it. veriss has not got there.

Extracting a safe subset of layout instructions without losing what CSS can express amounts to formalizing CSS as it
is today, and the work that implies is enormous. What exists now is the checker for the CSS people already write.
The language designs considered so far are in [ADR-0014](docs/adr/0014-component-style-language.md), [ADR-0015](docs/adr/0015-checkable-style-languages-and-portable-layout.md)
and [experiments/style-language/](experiments/style-language/README.md) (all Japanese).

## Where to start

| What you have | Use | Entry point |
| --- | --- | --- |
| Svelte 5 components | `veriss-svelte` | `npx veriss-svelte src/**/*.svelte` |
| Vue 3 single-file components | `veriss-vue` | `npx veriss-vue src/**/*.vue` |
| React with Linaria | `veriss-linaria` | `npx veriss-linaria src/**/*.tsx` |
| React with StyleX, vanilla-extract, CSS Modules, styled-components or plain `className` | `veriss-react` | `analyzeReact(source, options)` |
| Solid 1.x or 2.0 components | `veriss-solid` (not on npm yet) | `veriss-solid src/**/*.tsx` |
| TSRX components (`.tsrx`, Solid target) | `veriss-tsrx` (not on npm yet) | `veriss-tsrx src/**/*.tsrx` |
| HTML and CSS | `veriss` | `analyzeHTML(html, options)` from `veriss/html` |
| A running app in Playwright | `veriss-playwright` (not on npm yet) | `analyzePage(page, options)` |

The component checkers treat each branch of the template as a state: `v-if`, `{#if}`, `<Show>`, `cond && <X/>`,
a conditional class, a list at 0 and 2 items. A finding names the state it appears in, such as `[pinned=true]`.

They also check that a component's CSS stays inside the component (`E_SCOPE_*`), so that reusing it somewhere its
author did not plan for does not restyle other elements.

[docs/component-lint.md](docs/component-lint.md) (Japanese) has the options and
the output format, and [the adoption guide](docs/guide/README.md) (Japanese) walks through reading the findings and
wiring the checkers into CI.

`veriss-playwright` takes the other route. It reads the DOM after the app's scripts ran, including rules that
CSS-in-JS inserted through the CSSOM, and analyses that snapshot over the whole width range.

`analyzeLocator` limits
the check to one element and its ancestors. `checkContracts` checks conditions that belong to one app state at the
current viewport: that one element contains another, that two do not overlap, that a control can be clicked, that
the page does not scroll sideways.

## Install

Node.js 24 or later. Install the core, the adapter core and the checkers at the same version.

```sh
npm install -D veriss veriss-adapter-core veriss-svelte   # or veriss-vue, veriss-linaria, veriss-react
npx veriss-svelte --viewport 320-1280 src/**/*.svelte
```

The exit status is 1 when any error is reported, and 2 on a usage error. [CHANGELOG.md](CHANGELOG.md) says what to
adjust when upgrading.

`veriss-solid` and `veriss-playwright` are not on npm yet. Depend on the package directory from git with pnpm:

```json
{ "devDependencies": { "veriss-solid": "github:mizchi/veriss#<commit>&path:packages/solid-adapter" } }
```

The same form works for any package and any commit, including unreleased changes to the published ones.

## HTML and CSS from code

Save this as `check.mjs` and run `node check.mjs`:

```js
import { analyzeHTML } from 'veriss/html';

const report = analyzeHTML('<html lang="en"><body><main class="card"></main></body></html>', {
  name: 'Page',
  css: 'html, body { margin: 0 } .card { width: 360px; height: 20px }',
  viewport: { min: 320, max: 640, height: { min: 600, max: 600 } },
});

console.log(report.status);
console.log(report.diagnostics.find(finding => finding.code === 'E_LAYOUT_ITEM_SIZE')?.range);
```

It prints `violated`, and a range from 320px (included) to 360px (excluded): the card is 360px wide and fits only
from there up. [docs/layout-checking.md](docs/layout-checking.md) (Japanese) describes the layout model and the CSS
it covers.

## Examples

`examples/` holds broken components next to their fixes, each checked by the repository's tests:
[svelte](examples/svelte/), [vue](examples/vue/), [linaria](examples/linaria/) and [solid](examples/solid/).
[vue-app](examples/vue-app/) and [svelte-app](examples/svelte-app/) are whole apps checked end to end.

Three demos run in the browser:

- [SPA skeleton](https://mizchi.github.io/veriss/examples/#spa-skeleton): replay a navigation and compare footer
  movement and CLS with and without a skeleton, at two widths.
- [NIGHT RELAY](https://mizchi.github.io/veriss/examples/signal/): keyframes checked at build time, with CLS and
  control positions measured during playback. [Signal Atlas](https://mizchi.github.io/veriss/examples/signal/patterns/)
  has ten more motion studies.
- [PRISM PRESS](https://mizchi.github.io/veriss/examples/press/): a Svelte 5 app whose print button states and
  decorative keyframes are checked at build time, with a 12px counterexample to try
  ([source](examples/browser/press/README.md)).

## Packages

| Package | Directory | npm |
| --- | --- | --- |
| `veriss` | `packages/veriss` | 0.2.0 |
| `veriss-adapter-core` | `packages/adapter-core` | 0.2.0 |
| `veriss-react` | `packages/react-adapter` | 0.2.0 |
| `veriss-vue` | `packages/vue-adapter` | 0.2.0 |
| `veriss-svelte` | `packages/svelte-adapter` | 0.2.0 |
| `veriss-linaria` | `packages/linaria` | 0.2.0 |
| `veriss-solid` | `packages/solid-adapter` | not yet |
| `veriss-tsrx` | `packages/tsrx-adapter` | not yet |
| `veriss-playwright` | `packages/playwright-adapter` | not yet |

Each package's README covers what it reads and what stays Unknown. `veriss` also exports
[critical CSS](docs/critical-css.md) (`veriss/critical`) and [layout diff](docs/layout-diff.md) (`veriss/diff`), both
documented in Japanese.
[mizchi/isle](https://github.com/mizchi/isle) checks its components' layout contracts with `veriss`, and
[vlmkit](https://github.com/mizchi/vlmkit) runs it on rendered pages (`vlmkit check css <page>`).

## Docs

- [docs/static-check-checklist.md](docs/static-check-checklist.md) (Japanese): every CSS and DOM pattern checked, and
  how each was measured in browsers
- [docs/adr/](docs/adr/): design decisions
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, checks and the release workflow

## License

[MIT](LICENSE)
