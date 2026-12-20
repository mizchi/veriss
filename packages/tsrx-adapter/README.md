# veriss-tsrx

Checks [TSRX](https://github.com/tsrx-org/tsrx) components (`.tsrx`) with `veriss`: every branch of `@if` /
`@else if` / `@else`, `@switch` (`@case`, `@default`) and `@try` (the body, `@pending`), `@for` at 0, 1 and 2 items
(`@empty` at 0), every value of a literal-union prop, each state over a range of viewport widths. Scoped `<style>`
blocks are checked as TSRX scopes them.

```sh
npm install -D veriss veriss-adapter-core veriss-react veriss-solid veriss-tsrx
npx veriss-tsrx --viewport 320-1280 src/**/*.tsrx
npx veriss-tsrx --target isle --viewport 320-1280 src/**/*.tsrx   # read every file in the isle dialect
npx veriss-tsrx --component Panel src/Page.tsrx                    # one of the components a module exports
```

[examples/tsrx](../../examples/tsrx/README.md) has mistakes and their fixes, checked in the repository's tests.

```
src/broken/Banner.tsrx:4  error    E_LAYOUT_ITEM_SIZE  .banner.tsrx-60b76350 requires 480px but receives 400px on inline axis at viewport 400px × 690px (also: 1 box inside it reaches past the viewport)  [pinned=true]
    fix: give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink
```

The options and output are `css-lint`'s ([docs/component-lint.md](../../docs/component-lint.md)); the exit status is 1
when any error is reported, 2 on a usage error.

```js
import {analyzeTsrx} from 'veriss-tsrx';
import {lint, formatText} from 'veriss-adapter-core';
const result = analyzeTsrx(source, {file: 'Card.tsrx', pageCSS, viewport: {min: 320, max: 1280}, sourceLines: true});
console.log(formatText(lint(result, {file: 'Card.tsrx', source})));
```

## Two dialects

What an expression means depends on the target the component is compiled with, so the target picks the dialect it is
read in (`target` option, `--target` on the command line; without it, the module's imports: `isle` or `react` → that target, otherwise `solid`):

| `target` | Dialect | An `@for` item and its index |
| --- | --- | --- |
| `'isle'`, `'react'` | value: the language's own meaning, read from the `.tsrx` itself | the item's value; the index 0, 1, … |
| `'solid'` | what the TSRX Solid target renders, read from its output | Solid 2.0 accessors in a keyed `@for` (Unknown) |

In the value dialect a boolean or literal-union prop is enumerated, an array prop is checked at 0, 1 and 2 items (and
`@empty` at 0) and, when optional, also absent, each item is expanded with its own index, and an item's fields are placeholders: what a field decides is
taken alike for every item. A condition on a value not known statically is a choice of the state, the same wherever it
is tested. `@switch` takes the case of each value, `@try` is its body, `@pending` and `@catch`. The scope classes of a
`<style>` are the compiler's in both dialects. A component defined in the same module is expanded where it is used,
with the props its caller passes: a condition on a value the caller passed is the caller's choice, one on a value of its
own (an isle `track`) a choice per use. `examples/tsrx` compares every state with the React target's render.
With `summaries: {Name: ComponentSummary}` (from `inferSummary` in `veriss/component-summary`), a child is checked by its
summary in place of being expanded (an imported one too); where the parent's layout asks for the child's own size, a
child defined in the module is expanded instead and named in the result's `expanded`. `{children}` is a slot (a box with
no size, not placeholder text), and JSX children passed to a child with a summary are checked at the width of its slot.

With `resolve: file => source` and `file`, the `.tsrx` modules a component imports are resolved (named imports, aliases,
default exports, re-exports, `import * as NS`), and every component it renders is summarized from the leaves of the
graph (`summarizeModules(file, options)` returns them by `file#name`), then each child is checked by its summary; the
result's `dependencies` names their files and fingerprints. A cycle is `U_SUMMARY_CYCLE` and a module that does not parse
is its own reason, both `U_LAYOUT_CHILD_HOST` in the parent. The CLI reads the imports of the files it is given.

## How the solid dialect reads TSRX

A `.tsrx` module is compiled by the TSRX Solid target (`@tsrx/solid`, pinned) and the output, Solid 2.0 TSX, is read by
`veriss-solid` in its 2.0 dialect ([ADR 0030](../../docs/adr/0030-tsrx-adapter.md)). The states and the scope classes
are therefore those the target renders, and positions are mapped back to the `.tsrx` source through the compiler's
source map.

- The component is the default export; else the only exported function; else name it with `component`.
- A scoped `<style>` applies to its siblings and everything below them, through a `tsrx-<hash>` class on each element
  in scope. The element that holds the `<style>` is not in scope: a rule for its own class is left out, as TSRX leaves
  it out. The hash comes from the file's base name and the CSS, so the output does not depend on the checkout path.
- `target` (option): `'solid'`, `'react'` or `'isle'` ([Two dialects](#two-dialects)). Any other is Unknown
  (`U_TSRX_TARGET`), never a pass.
- A `.tsrx` that does not compile is a compile error at its line, with TSRX's own code (`TSRX2011`, …) for a rule of
  the language.

## Not checked (Unknown)

In the value dialect: a child component it does not expand (`U_TSRX_CHILD_COMPONENT`: one imported from another module
or written as a member like `<UI.Card>`, one given or reading children, props given by a spread, recursion, nesting
deeper than `maxDepth`, 8 by default), a spread (`U_TSRX_SPREAD`), a `style` given an
expression (`U_TSRX_STYLE`), a class not known statically (`U_TSRX_DYNAMIC_CLASS`), a setup statement other than
`const` / `let` / a function declaration (`U_TSRX_STATEMENT`), a `<style>` assigned to a name or applied with
`apply` (`U_TSRX_STYLE_APPLY`), an expression it does not evaluate where it is not text (`U_TSRX_EXPRESSION`), and
more states than `maxStates` (`U_TSRX_LIMIT`).

In the solid dialect:

- A keyed `@for` whose markup reads its item or its index (`U_TSRX_FOR_KEYED_ITEM`): the Solid target compiles it to
  `<For keyed={…}>`, whose children Solid 2.0 calls with the item and the index as accessors, so `{item.title}` renders
  empty and `i === 0` is false (measured with solid-js 2.0.0-rc.3, 2.0.5 and 2.0.6).
- An `@for` with an index and no key whose markup reads its item (`U_TSRX_FOR_INDEXED_ITEM`): it compiles to
  `<For keyed={false}>`, which passes the item as an accessor (the index is the number; measured with 2.0.6).
- An `@for` with neither, or whose markup reads neither (a handler may), is read. Only the `@for` blocks of the
  component checked count.
- `@catch` (`U_TSRX_EXPRESSION`): the target writes the error binding as a statement in `<Errored>`'s fallback.
- What `veriss-solid` does not read in Solid 2.0 (`U_TSRX_*` where it says `U_SOLID_*`): child components, `<Dynamic>`,
  `<Portal>`, a class or style that is not a literal or a condition of literals, and the rest of
  [its list](../solid-adapter/README.md#not-checked-unknown).
