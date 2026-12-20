# veriss-adapter-core

The part the component adapters (Svelte, Vue, React with StyleX or Linaria) share: template states as choices,
the analysis of every state with `veriss`, the findings per state, and the lint output. It depends
on the core; the core knows nothing of components.

```js
import {analyzeStates, lint, formatText, recommended} from 'veriss-adapter-core';

// An adapter turns a component into its states ({html, choices}) and its CSS.
const result = analyzeStates({states, css, unknowns, assumptions}, {pageCSS, viewport, accessibility: true, assumeText: true});
result.status;    // verified only if every state is verified and the adapter met nothing Unknown
result.findings;  // [{code, box, path, severity, message, states, html}]

// Lint messages: the recommended rules (checked against Chromium), with source lines and states.
const messages = lint(result, {file: 'Card.vue', source});
console.log(formatText(messages));
```

## Host widths

`host: {min, max}` places the component root at an allocated width of that range in place of the viewport, as
`data-veriss="host: fill <min>px <max>px"` on the root does, without writing it in the source. CSS that reads the
viewport (`@media`, viewport units, `position: fixed`) is then Unknown (`U_LAYOUT_HOST`), and a root that says another
host is a conflict. The result carries `host`, which `inferSummary` from `veriss/component-summary` reads:

```js
import {inferSummary} from 'veriss/component-summary';
const summary = inferSummary(analyzeStates(component, {pageCSS, viewport, host: {min: 0, max: 1200}}), {component: 'Card', file, source});
summary.host.verified; // [{minExact: '360', maxExact: '1200', ...}]: the widths a parent may give the root
```

`summaries: {Name: ComponentSummary}` checks the child components an adapter marks with a boundary against their
summaries (`checkChildren`), in place of leaving them Unknown; the result lists them in `dependencies`. An adapter passes
the tag's line in `boundary(kind, name, contract, rootClasses, retired, line)` so a finding about the child is at the tag.
An adapter marks `{children}` with `boundary('slot', 'children', undefined, [], [], line)`: a box with no size, reported
as an info `OBLIGATION` (the width the children must fit) or `U_LAYOUT_SLOT_SIZE`. Markup passed to a child with a
summary goes between `<!--isle-children:ID-->` and `<!--/isle-children:ID-->` right after the child's boundary; it is
analysed in each of the parent's states and checked at the width of the child's slot, on the parent's lines.

## Choices and states

`merge`, `choose`, `product(lists, {maxStates})` and `conditionKey` build the states: a choice names the
condition a branch takes (`!` for its negation); combinations that take one condition both ways are dropped, and
more than `maxStates` states is Unknown.

## lint

- `profile: 'recommended'` (default) keeps the rules in `recommended` (code → severity and a fix): their verdicts
  are compared with Chromium in the e2e suites and the differential fuzz harnesses. `profile: 'all'` keeps every
  error and warning.
- Findings outside the rule set are kept as `info` ("outside the recommended rules"); a box the analysis does not
  go into is "not checked", as are the adapter's and each state's Unknowns. Nothing found disappears.
- Page-level rules (h1, main landmark, skip link, landmarks) are left out for a component; `page: true` keeps them.
- `assumeText` sizes text without a font contract as one 24px line with no minimum width, and says so as an
  assumption. Inline svg content and phrasing elements inside text are not separate text boxes.
- `defaultFontSize` (px) resolves `rem` against an assumed browser default font size when the page does not set a
  px root size; it is listed as an assumption. The CLI passes 16.
- `textMetrics` (from `loadTextMetrics`) with `fonts`: assumed texts whose computed font is one of those families
  are measured instead (a first pass reports each text's font, `reportTextFonts`; a second analyses with the derived
  contracts). The CLI's `--font Family=file.ttf` sets them.
- A state whose analysis throws is Unknown (`U_ADAPTER_ANALYSIS`), never a crash.
- A component its compiler rejects (a Svelte `CompileError`, a Babel syntax error, a Vue SFC parse error) is a result
  with `compileErrors` (`notCompiled`), never an exception; `lint` reports each as `E_ADAPTER_COMPILE` (error) at its line and column.

The command line is `runLint({argv, adapters, name})` from `veriss-adapter-core/cli` ([docs/component-lint.md](../../docs/component-lint.md)):
`tools/css-lint.mjs` runs it with every adapter of the workspace, and the `veriss-svelte` and `veriss-linaria` bins with
their own. It returns the exit status (1 on any error, 2 on a usage error).
