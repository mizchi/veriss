# veriss-solid

Checks [Solid](https://www.solidjs.com/) components with `veriss`: every branch of the JSX as a state (`<Show>`,
`<For>`, `<Index>`, `<Switch>` / `<Match>` from `solid-js`, `cond && …`, `a ? b : c`), every state over a range of
viewport widths. Styles come from plain `class` strings with an external stylesheet, `classList`, `style` objects,
and [solid-styled-components](https://github.com/solidjs/solid-styled-components) (`styled('tag')`, `styled.tag`,
`css` at the module level and in the JSX), and vanilla-extract `.css.ts` modules (with `file` and `resolveModule`,
as in `veriss-react`). It is the React adapter's JSX expansion (`veriss-react`) read in Solid's dialect; there is one
implementation ([ADR 0023](../../docs/adr/0023-solid-adapter.md)). Solid 1.x and 2.0 are read, each in its own
dialect ([Solid 2.0](#solid-20)).

```sh
npm install -D veriss-solid
npx veriss-solid --viewport 320-1280 src/**/*.tsx
```

[examples/solid](../../examples/solid/README.md) has mistakes and their fixes, checked in the repository's tests.

```
Styled.tsx:21  error    E_LAYOUT_ITEM_SIZE  .sc-Button-10han5o.sc-Button-1tv96n8 requires 600px but receives 460px on inline axis at viewport 460px × 690px  [wide=true]
    fix: give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink
```

`.js`, `.jsx`, `.ts` and `.tsx` files are read. The options and output are `css-lint`'s
([docs/component-lint.md](../../docs/component-lint.md)); the exit status is 1 when any error is reported, 2 on a usage
error.

```js
import {analyzeSolid} from 'veriss-solid';
import {lint, formatText} from 'veriss-adapter-core';
const result = analyzeSolid(source, {pageCSS, viewport: {min: 320, max: 1280}, sourceLines: true});
console.log(formatText(lint(result, {file: 'Card.tsx', source})));
```

## How Solid is read

- `class` and `classList={{ name: cond }}` (a name with spaces is several classes). A computed key names the class its
  value is when that is known: `classList={{ [pinned]: cond }}` with `pinned` a `css` class or a string constant; any
  other computed key (and one the component binds itself) is Unknown. A class named by more than one key is Unknown:
  Solid's server and browser output need not agree on it. A `style` object is written as
  Solid writes it: keys and values as given, so `fontSize` is not `font-size` and `width: 10` has no unit.
- `on:`, `oncapture:`, `use:`, `prop:` and event handlers are not attributes; `attr:x` and `bool:x` are the attribute `x`.
- Control flow is read only when imported from `solid-js`: a local component named `Show` is a child component.
  `<For>` and `<Index>` take 0, 1 and 2 items (`fallback` at 0), all items taking the same branch; a child that reads
  its index where its markup depends on it (a condition, an attribute, a class) is Unknown, since its items differ; in
  text, a handler, a ref or as a property name (`item.index`) it may. `<Switch>` takes the first `<Match>`
  that holds, or its `fallback`.
- solid-styled-components: a `${prop => …}` interpolation is evaluated per state, as for styled-components in
  `veriss-react`. A `css` written in the JSX (`class={css`width: ${props.wide ? '600px' : '100px'};`}`) is a class
  per value of its interpolations: module constants, literals, literal-union props and conditions of them. Anything
  else interpolated there is Unknown.

## Solid 2.0

A component is read as Solid 2.0's when `analyzeSolid` / `expandSolid` are given `{solid: 2}`, when it imports
`@solidjs/web` (2.0's only), or when the `solid-js` in the `node_modules` nearest its `file` is 2.x (the CLI gives
each file). `{solid: 1}` forces 1.x. In 2.0:

- `class` is a string, `{ name: cond }` or an array of them, written (`class=""` when no class is on) for any value but
  a literal `false`, as 2.0's server render writes it (nested; `true`, `false`, `null` skipped). A class named in
  more than one place (a key, a string, either branch of a condition) is Unknown: a later object's key overrides an
  earlier one.
- An attribute given `true` is present and empty, one given `false`, `null` or `undefined` is left out: `aria-expanded={open}`
  with a boolean `open` is `aria-expanded=""` or absent, not `"true"` / `"false"`. A condition (`a === b`, `!a`) on any
  attribute is present or absent; a prop or a variable is a placeholder value or absent.
- `<Loading>` and `<Errored>` are their children, or their `fallback` (a state of its own per boundary: `#pending`,
  `#error`). `<Reveal>` is its children (`collapsed` is Unknown). `<Repeat count>` repeats its child (0, 1 and 2 times when `count`
  is not a literal); a child that reads its index other than as text (`{i}`) is Unknown. `<Dynamic>` and `<Portal>` come from `@solidjs/web`.
- What 1.x read and 2.0 dropped is Unknown (`U_SOLID_REMOVED_API`), not read as 1.x reads it: `classList`, `className`,
  `htmlFor`, `attr:`, `bool:` and `use:` (2.0 writes each as an attribute of that very name), and `<Index>`.

[examples/solid2](../../examples/solid2/README.md) compares every state with what Solid 2.0 renders.

## Not checked (Unknown)

`<Dynamic>` and `<Portal>`, `innerHTML` / `textContent`, a `class` or `style` that is not a literal or a condition of
literals, a `css` in the JSX interpolating a value not known statically, `${Other}` selectors and `styled(Component)` with solid-styled-components,
and child components (checked in their own files). Each is reported as an Unknown (`U_SOLID_*`, `U_STYLED_*`), never as
a pass.
