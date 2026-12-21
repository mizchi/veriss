# veriss-svelte

A Svelte 5 component adapter for `veriss`, written to check that the verifier core is not tied to
Isle's template language. It depends on the core; the core does not depend on it.

```js
import {analyzeSvelte} from 'veriss-svelte';
const report = analyzeSvelte(source, {pageCSS, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, selectors: true});
report.status;            // verified only if every template state is verified and nothing was Unknown
report.states;            // [{choices, html, report}] — one veriss report per state
report.selectors.warnings // selectors unused in every state (agrees with Svelte's css_unused_selector)
report.findings          // [{code, box, severity, message, states}] — every error/warning and the states it holds in
```

## What a state is

| Template | Choices |
|---|---|
| `{#if x}…{:else}…{/if}` | `x` true / false (`{:else if}` nests) |
| `class:name={x}` | `x` true / false |
| `class={x ? 'a' : 'b'}` | `x` true / false |
| `attr={x ? 'a' : 'b'}` (any attribute, literal values) | `x` true / false |
| `{#each list as item}` | item counts `eachCounts` (default 0, 1, 2), `{:else}` at 0 |
| `{#await p}` | pending / then / catch |

The same expression source is the same choice (`{#if open}` and `class:active={open}`), and `!x` is its negation.
A prop typed (in `<script lang="ts">`, inline or through a local `type` / `interface`, aliases included) as a union of
literals is one choice per value, also when it is only compared: `filter === 'all'` and `filter === 'read'` are never
both true. JSDoc types are not read.
Other correlations are not known, so states the component can never reach may be checked too: a violation may lie in
an unreachable state, while a verified result covers every enumerated state. `{#each}` is a finite model (the listed
counts, every item taking the same choices); the report's `coverage.assumptions` says so.

## Scoped CSS

Each component is analysed with its own `<style>` and the page CSS only, which is what Svelte's hash scoping gives: the
same class name in two components never meets. A selector that matches none of the component's own elements is unused
even when it points into a child component, `{@render}` or `{@html}` (as Svelte's `css_unused_selector`); only a
`:global(…)` part reaches out, and that is `E_SCOPE_ESCAPE`.

## Child components

Given the file (the CLI gives it), a child imported from a relative `.svelte` file is checked by its summary
(ADR-0031): the children are summarized from the leaves, and the parent checks each tag against the width it gives
(`E_LAYOUT_CHILD_HOST`). `{@render children()}` (or `<slot />`) is the default slot and `{@render header()}` (or
`<slot name="header" />`) a named one, for a snippet that is a prop; the tag's content, its `{#snippet header()}` blocks
and its `slot="header"` elements are checked at the width of the slot of that name. A `--custom` property on the tag,
and a snippet passed as an attribute named as one of the child's slots, keep the tag `U_SVELTE_COMPONENT`. A rule of the
parent with `:global(…)` that may style the child's elements is `U_SUMMARY_SCOPE`; its scoped rules do not reach them.
The rules that are `:global(…)` alone in the imported components are the page's CSS. `summaries: false` turns it off.

## Unknown

Child components that are not resolved, `{@html}`, `{@render}` of a snippet that is not a prop, `<slot>` with fallback content, `<svelte:element>`, a dynamic `class={…}` that is not a literal
conditional, `style:` directives and dynamic `style`, attribute spreads, and more states than `maxStates` (default 64).
Other dynamic attributes are rendered with a placeholder value and listed in `coverage.assumptions`; `{expression}`
text is placeholder text, sized by the box contracts.

## Checks

- `test/new-checks.test.mjs` with `fixtures/Settings.svelte`: the newer checks (inert grid-column on a flex item, a
  display: none checkbox behind its label, physical padding in rtl, sticky in an overflow-x wrapper, controls keeping
  the UA font size, a see-through sticky bar, an unused selector) each fire in exactly the states the template makes
  them true; `e2e/layout-svelte.spec.mjs` checks the same states server-rendered in Chromium (Tab order, font sizes,
  widths, sticky position).

- `test/adapter.test.mjs`: the expansion against Svelte's own SSR (`svelte/server`) for every state, unused selectors
  against the compiler's `css_unused_selector`, and the Unknown cases.
- `e2e/layout-svelte.spec.mjs`: the server-rendered component with Svelte's scoped CSS in Chromium; box heights and
  the violated state agree with the analysis.

## Command line

```sh
npm install -D veriss-svelte
npx veriss-svelte --viewport 320-1280 src/**/*.svelte
```

The options and output are `css-lint`'s ([docs/component-lint.md](../../docs/component-lint.md)); the exit status is 1
when any error is reported.
