# veriss-vue

A Vue 3 single-file component adapter for `veriss` (through `veriss-adapter-core`), with the `veriss-vue` command line.
It depends on the core; the core does not depend on it.

```js
import {analyzeVue} from 'veriss-vue';
const report = analyzeVue(source, {pageCSS, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, selectors: true});
report.status;            // verified only if every template state is verified and nothing was Unknown
report.states;            // [{choices, html, report}] — one veriss report per state
report.selectors.warnings // selectors unused in every state (kept apart from findings)
report.findings           // [{code, box, severity, message, states}] — the states' layout / accessibility / CSS / scope findings
report.compileErrors      // [{message, line, column}] when the SFC does not build (a missing end tag); absent otherwise
```

`findings` holds neither the compile errors nor the selector warnings. For every diagnostic the command line prints
(compile errors, findings, selector warnings, and what was not checked), pass the report to `lint`:

```js
import {lint} from 'veriss-adapter-core';
const messages = lint(report, {file: 'Card.vue', source}); // [{file, line, severity, code, message, fix?, states?}]
```

## What a state is

| Template | Choices |
|---|---|
| `v-if` / `v-else-if` / `v-else` | branch k when its condition holds and every earlier one does not |
| `v-show="x"` | `x` true / false (`style="display: none"` when false) |
| `:class` string, object, array, literal ternary | each condition true / false |
| `:attr="x ? 'a' : 'b'"` (literal values) | `x` true / false |
| `v-for` | item counts `eachCounts` (default 0, 1, 2; the CLI checks 0 and 2), every item taking the same choices |
| `defineProps<{ status: 'Active' \| 'Pending' }>()` | each literal value, as the text of `{{ status }}` |
| a literal default (`withDefaults`, `default:`) | the default, and placeholder text for any other value |

The same expression source is the same condition, and `!x` is its negation. Other correlations are not known, so
states the component can never reach may be checked too. `v-for` is a finite model (the listed counts, every item
taking the same choices); the report's `coverage.assumptions` says so. `{{ expression }}` text is placeholder text
(`…`), sized by the box contracts; other dynamic attributes are rendered with a placeholder value.

## Styles and scope

- `<style scoped>`: a selector matches this component's own elements. Analysed alone, the component's scoped selectors
  are its elements' selectors, so `:deep(x)` and `:slotted(x)` are read as `x`, and a selector holding `:global(x)` as
  `x` alone (Vue's compiler drops the rest: `:global(.a) .b` is `.a`), for the layout; each is reported as
  `E_SCOPE_ESCAPE` (it reaches past the component).
- A plain `<style>` is global CSS: a selector that does not go through a class this component owns is
  `E_SCOPE_GLOBAL`. A component may have both; each sheet is judged by its own mode.
- An ancestor the component does not render (`.theme-dark .panel`) is `E_SCOPE_OUTSIDE`: Vue's scoped CSS puts the
  scope attribute on the subject only, so the ancestor can be anything on the page.
- A child component's root element carries the parent's scope attribute too (Vue's attribute fallthrough). The class
  written on a child's tag (`<BookCard class="card">`) is kept on the boundary, so the parent's `.card` (or
  `.item > .card`) is a selector that may style that root, not an unmatched one. The child's layout is not known
  here, so what the rule does to it is not checked in either file, unless the child is composed (below).
- `<style module>` is read as a CSS module (as `*.module.css` is in veriss-react): `$style.x` in the template
  (`name.x` for `<style module="name">`), in `:class` strings, arrays, conditionals and `{ [$style.x]: cond }`, gives the
  element the module's class, renamed `cm-<component>-<class>` for the analysis and named as written in what is
  reported. The module's rules are checked against the markup at their lines in the SFC; a class it does not define
  is `E_CSS_MODULE_CLASS`. A top-level `const s = useCssModule()` (or `useCssModule('name')`) in `<script setup>` makes
  `s.x` in the template read that module the same way. Any other use of `useCssModule()` (a `let`, a call inside a
  function, a name that is not a string literal, `setup()` in a plain `<script>`), a name no `<style module>` has,
  `<style module scoped>` and a module in a preprocessor's language are `U_VUE_CSS_MODULE`.

## Child components

Given the file (the CLI gives it), a child imported from a relative `.vue` file in `<script setup>` is checked by its
summary (ADR-0031): the children it imports are summarized from the leaves, and the parent checks each tag against
the width it gives (`E_LAYOUT_CHILD_HOST`). The markup passed to the default slot and to each named slot
(`<template #header>`) is checked at the width of the child's slot of that name. A `<slot>` with a written name and
no fallback content is such a slot; one with fallback content or a bound name stays `U_VUE_SLOT`. A tag that something
falls through on (a `class`, a `style`, an attribute that is not a prop, `v-show`, `v-bind="obj"`, a directive) stays
`U_VUE_COMPONENT`, and a tag whose size the parent's layout asks for is `U_LAYOUT_CHILD_SIZE`: `--compose` expands them.
A rule of the parent that may style the child's elements is `U_SUMMARY_SCOPE` (read from the selector's last compound
only: a scoped rule that reaches only the child's root is Unknown too). The plain (not scoped, not module) `<style>`
of every component in the graph is the page's CSS. `summaries: false` in the API turns the summaries off.

### `--compose`

With `--compose` (`compose: true` and `file` in the API), a child imported from a relative `.vue` file in
`<script setup>` is expanded in place of its tag, with every state of its own, and the CSS is scoped as Vue's compiler
scopes it (`data-v-<id>` on each component's elements and selectors, the parent's id on the child's root too). The
parent's scoped `.card` then lays out `<BookCard class="card">`'s root, and does not reach the child's own elements.
A finding on a child's element is reported at the child's tag, with the child's file and line
(`(inside BookCard.vue:14)`). A package import, a component that imports itself, a child that does not compile, and
more than 4 levels stay `U_VUE_COMPONENT`. The static `class` and attributes on the tag go to a single root, as
Vue passes them (on through a child whose root is another child, and not to a child with `inheritAttrs: false` or a
prop of that name). Attributes on a child with more than one root, bound attributes (`:class`, `:style`, `:id`) and
directives (`v-show`) on the tag are `U_VUE_FALLTHROUGH`. Two tags of one child take their states apart (`Toggle`,
`Toggle#2`), and a `noshift` contract compares only the states of the component that declares it. The states multiply, so a composed check takes longer
([ADR 0022](../../docs/adr/0022-component-composition.md)).

## Unknown

Child components that are not resolved (`U_VUE_COMPONENT`: check the child's file too), a `<slot>` with fallback content or a bound name, `v-html`, `<component :is>`, a dynamic
`:class` that is not a literal string, object, array or conditional, a dynamic `:style`, `useCssModule()` other than as a top-level const in `<script setup>`, a `<style module>` that is scoped or in a preprocessor's language, other
directives (`v-custom`), and more states than `maxStates` (default 64).

## Command line

```sh
npm install -D veriss veriss-adapter-core veriss-vue
git ls-files -z -co --exclude-standard '*.vue' | xargs -0 npx veriss-vue --viewport 320-1280
```

The options and output are `css-lint`'s ([docs/component-lint.md](../../docs/component-lint.md)); the exit status is 1
when any error is reported. The guide (Japanese) is [docs/guide/vue.md](../../docs/guide/vue.md), with worked pairs in
[`examples/vue/`](../../examples/vue/) and an app in [`examples/vue-app/`](../../examples/vue-app/).

## Checks

- `test/adapter.test.mjs`: every expanded state against Vue's own `vue/server-renderer` output, and the Unknown cases.
- `test/scoped.test.mjs`: scoped CSS against Vue's `compileStyle` (the attribute on the subject; `:deep()` moving it),
  scope findings on their rule's line, and a parent's rule for the class on a child's tag.
- `e2e/layout-vue.spec.mjs`: the server-rendered component laid out in Chromium against the analysis.
