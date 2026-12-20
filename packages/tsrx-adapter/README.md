# veriss-tsrx

Checks [TSRX](https://github.com/tsrx-org/tsrx) components (`.tsrx`) with `veriss`: every branch of `@if` /
`@else if` / `@else`, `@switch` (`@case`, `@default`) and `@try` (the body, `@pending`), `@for` at 0, 1 and 2 items
(`@empty` at 0), every value of a literal-union prop, each state over a range of viewport widths. Scoped `<style>`
blocks are checked as TSRX scopes them.

```sh
npm install -D veriss veriss-adapter-core veriss-react veriss-solid veriss-tsrx
npx veriss-tsrx --viewport 320-1280 src/**/*.tsrx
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

## How TSRX is read

A `.tsrx` module is compiled by the TSRX Solid target (`@tsrx/solid`, pinned) and the output, Solid 2.0 TSX, is read by
`veriss-solid` in its 2.0 dialect ([ADR 0030](../../docs/adr/0030-tsrx-adapter.md)). The states and the scope classes
are therefore those the target renders, and positions are mapped back to the `.tsrx` source through the compiler's
source map.

- The component is the default export; else the only exported function; else name it with `component`.
- A scoped `<style>` applies to its siblings and everything below them, through a `tsrx-<hash>` class on each element
  in scope. The element that holds the `<style>` is not in scope: a rule for its own class is left out, as TSRX leaves
  it out. The hash comes from the file's base name and the CSS, so the output does not depend on the checkout path.
- `target` (option): `'solid'`, the only target read. Any other is Unknown (`U_TSRX_TARGET`), never a pass.
- A `.tsrx` that does not compile is a compile error at its line, with TSRX's own code (`TSRX2011`, …) for a rule of
  the language.

## Not checked (Unknown)

- A keyed `@for` whose markup reads its item (`U_TSRX_FOR_KEYED_ITEM`): the Solid target compiles it to
  `<For keyed={…}>`, whose children Solid 2.0 calls with the item as an accessor, so `{item.title}` renders empty
  (measured with solid-js 2.0.0-rc.3 and 2.0.5). An unkeyed `@for`, or a keyed one whose markup does not read the item,
  is read.
- `@catch` (`U_TSRX_EXPRESSION`): the target writes the error binding as a statement in `<Errored>`'s fallback.
- What `veriss-solid` does not read in Solid 2.0 (`U_TSRX_*` where it says `U_SOLID_*`): child components, `<Dynamic>`,
  `<Portal>`, a class or style that is not a literal or a condition of literals, and the rest of
  [its list](../solid-adapter/README.md#not-checked-unknown).
