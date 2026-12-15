# veriss-solid

Checks [Solid](https://www.solidjs.com/) components with `veriss`: every branch of the JSX as a state (`<Show>`,
`<For>`, `<Index>`, `<Switch>` / `<Match>` from `solid-js`, `cond && …`, `a ? b : c`), every state over a range of
viewport widths. Styles come from plain `class` strings with an external stylesheet, `classList`, `style` objects,
and [solid-styled-components](https://github.com/solidjs/solid-styled-components) (`styled('tag')`, `styled.tag`,
`css` at the module level and in the JSX), and vanilla-extract `.css.ts` modules (with `file` and `resolveModule`,
as in `veriss-react`). It is the React adapter's JSX expansion (`veriss-react`) read in Solid's dialect; there is one
implementation ([ADR 0023](../../docs/adr/0023-solid-adapter.md)). Solid 1.x is the target.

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
  `<For>` and `<Index>` take 0, 1 and 2 items (`fallback` at 0); `<Switch>` takes the first `<Match>` that holds, or
  its `fallback`.
- solid-styled-components: a `${prop => …}` interpolation is evaluated per state, as for styled-components in
  `veriss-react`. A `css` written in the JSX (`class={css`width: ${props.wide ? '600px' : '100px'};`}`) is a class
  per value of its interpolations: module constants, literals, literal-union props and conditions of them. Anything
  else interpolated there is Unknown.

## Not checked (Unknown)

`<Dynamic>` and `<Portal>`, `innerHTML` / `textContent`, a `class` or `style` that is not a literal or a condition of
literals, a `css` in the JSX interpolating a value not known statically, `${Other}` selectors and `styled(Component)` with solid-styled-components,
and child components (checked in their own files). Each is reported as an Unknown (`U_SOLID_*`, `U_STYLED_*`), never as
a pass.
