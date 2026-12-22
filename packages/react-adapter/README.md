# veriss-react

A React (JSX/TSX) adapter for `veriss`, with the style systems that leave a static stylesheet.

```js
import {analyzeReact} from 'veriss-react';
analyzeReact(source, {pageCSS, viewport, accessibility: true});            // StyleX or Linaria in the module
analyzeReact(source, {pageCSS, viewport, css: readFileSync('app.css', 'utf8')}); // plain classNames
```

| JSX | Choices |
|---|---|
| `{cond && <X/>}`, `{cond ? <A/> : <B/>}` | `cond` true / false |
| `{xs.map(x => <Li/>)}` | item counts `eachCounts` (default 0, 1, 2) |
| `className={cond ? 'a' : 'b'}`, `cx(a, cond && b, {c: d})` | each condition true / false |
| `{...stylex.props(s.a, cond && s.b, c ? s.d : s.e)}` | each condition true / false |
| `attr={cond ? 'a' : 'b'}` | `cond` true / false |

**StyleX**: `stylex.create` objects are read statically; `stylex.props(...)` merges per property with the later
argument winning (StyleX's rule, independent of definition order), including condition objects (`default`,
`':hover'`, `'@media …'`). Each element state gets one class with its merged declarations.
**Linaria**: `css```, `styled.tag``` become a class per template in definition order; `&` nesting and `@media`
blocks are flattened.
**vanilla-extract** (with `file` and `resolveModule`): the `.css.ts` modules a component imports are read
statically, never run. `style()`, `style([...])` compositions, `styleVariants()` and `globalStyle()` on a class of
these modules are evaluated over values the modules determine (literals, constants, other `.css.ts` modules' exports),
and the CSS is made by vanilla-extract's own `transformCss` (loaded from the project that uses it), so
its property names, px units and `@media` order are its own. `styles.root`, `width[props.size]` (a literal-union
prop picks the variant per state) are classes. A declaration whose value is not known (`vars.*` from `createTheme`,
`createVar`) is left out and reported (`U_VANILLA_EXTRACT`), as are the other APIs (`recipe`, `keyframes`,
`fontFace`) and a `globalStyle` on no class of these modules.

**CSS Modules** (`*.module.css`, through `resolveModule`, else read from disk next to `file`): the module's classes
and keyframes are local, renamed `cm-<module>-<class>` for the analysis and named as written in what is reported.
`styles.card`, `styles['title-big']`, `styles[props.tone]` and `composes` (local, `from './x.module.css'`,
`from global`) give the element its classes. Every rule of the module, nesting included, is analysed: with
`selectors: true`, a rule no element matches (`W_CSS_SELECTOR_UNMATCHED`) or whose combinators the markup does not hold
(`W_CSS_SELECTOR_RELATION`) is reported at its line in the module. A class the module does not define is
`E_CSS_MODULE_CLASS`; `@value`, a dashed class read in camelCase (the bundler's `localsConvention`) and an unresolved
module are `U_CSS_MODULES`. The local classes are the component's for the scope checks (`E_SCOPE_GLOBAL` for a rule
with none, `E_SCOPE_ESCAPE` for `:global(…)`).

**Child components** (with `file`; imports through `resolveModule`): the components a component renders (functions of
its module, relative imports) are summarized from the leaves and each tag is checked by its child's summary (ADR-0031):
`E_LAYOUT_CHILD_HOST` where the width the parent gives is too narrow, Unknown (`U_LAYOUT_CHILD_*`) where the parent
asks for the child's own size. A tag given `className`, `class`, `classList`, `style`, a spread or a prop that may be
markup (anything but a string, a number or a boolean the analysis can show), and a tag whose name the component binds
itself (a prop, a parameter), stays `U_REACT_COMPONENT`. The plain stylesheets the graph imports or re-exports (`import './x.css'`, not `import type`)
are the page's CSS (an unresolved one, or one only an import of type specifiers brings, is `U_REACT_STYLESHEET`); a rule of the parent that may style the child's elements, or of the child that may style
the children passed, otherwise than where they were analysed, is `U_SUMMARY_SCOPE`. `summaries: false` turns it off.

**styled-components** (imported from `styled-components`): a `styled.tag` / `styled(Styled)` template is evaluated
for the props each element passes. An element gets a stable class per component (`sc-Name-<hash of its module>`, what `${Other}` selectors
refer to) and one class per evaluated CSS. A literal prop is its value; any other prop expression is first evaluated in
the component (its props, the `const` bindings of its body, module tables and functions, `useTheme()`), and otherwise
is a condition when the template tests it (`$open ? … : …`, `$x && css```) and one of its values when the
component's props type is a literal union. Props types are read across modules (aliases, interfaces with `extends`,
intersections, unions of object types, `forwardRef<Ref, Props>` / `memo<Props>` / `React.FC<Props>`); an optional
member counts when it has a literal default. `{...rest}` on a styled element carries the props the component did not
destructure, `{...props}` all of them (read as absent, and reported, past `maxStates` variants). `theme` comes from
`options.theme`. Interpolation functions may use `if` / `switch` / `const`, call module functions (in their own
module), build objects, and use pure built-ins (`includes`, `slice`, `map`, `match`, `parseInt`, `Math.*`, …);
`keyframes``` is its generated name. Module constants, `css``` fragments and `${Other}` references are inlined;
nested rules are lowered with their template lines, so `selectors: true` reports `W_CSS_SELECTOR_RELATION` at the
line of the nested selector with the edge it assumes (`nesting: {path, relation}`).

*Dynamic values.* A declaration whose value depends on a prop that is not a literal (`width: ${({ $w }) => $w}`) is
a dynamic value. Declared in `options.dynamicValues` by `'Component.property'` (`{'Container.width': ['100px',
'auto']}`), each value is a state (choice `dynamic:Container.width`). Undeclared, it is kept as the placeholder
`-veriss-dynamic(id)`, which the core ranks in the cascade like any declaration: where a higher-ranked declaration
(importance, layer, specificity, order) beats it, it does not matter; where it wins, `E_LAYOUT_DYNAMIC_VALUE` names
the template line and the key to declare. A key may be a pattern (`*` matches any characters: `'*.width'`); an
exact key wins over patterns, and patterns are tried in order. The value `'ignore'` leaves that declaration out
unchecked, by choice: it is listed in the assumptions, not reported. Other Unknown values (a missing theme key, a call or statement the
evaluator does not follow) leave the declaration out and are reported (`U_STYLED_THEME`, `U_STYLED_VALUE`,
`U_STYLED_INTERPOLATION`).

`styled(Component)` of a function component (in this module or a resolved
one, forwardRef/memo included) renders that component with the generated classes as its `className` (taken through
`className`, `props.className` or a rest spread), the wrapper's children, and the props it was given: a condition on a
prop given as a literal is decided by it, one given as an expression is the wrapper's condition, and the component's
other conditions are named `Component:key`. `styled(Component)` of a package component, a dynamic `as` and other
spreads on a styled element are Unknown.

`.attrs({...})` (an object literal, or a function of no props returning one, of string, number and boolean values) is
props the component passes itself: they win over the element's own of the same name, take its place among the
attributes, feed the template, and render. `.withConfig({ shouldForwardProp: prop => !SET.includes(prop) })` (or
`!SET.has(prop)`, with `SET` an array or `new Set` of string literals, inline or a module const) keeps those names off
the DOM; transient props (`$x`) stay off either way. Both were checked against styled-components' own server render.
Any other `.attrs` or `.withConfig` (a function of props, `isPropValid`, an object value) is `U_STYLED_CONFIG`: the
props that reach the element are not known.

*Props that leak to the DOM.* A prop that reaches a DOM element without being an HTML or SVG attribute
(html-element-attributes, svg-element-attributes) or React's own name for one is `W_REACT_PROP_LEAK`, at the JSX
attribute, saying what React does with it: a name with capitals it does not know warns "does not recognize the prop"
(and is written unless its value is a boolean), a lowercase one is written silently, `true` or `false` on a name that
is not a boolean attribute warns "Received `false` for a non-boolean attribute" and is left out, and a known name in
the wrong case warns "Did you mean". On a styled element, transient props and the names its `shouldForwardProp`
excludes are not leaks; the finding suggests either. React's names and the ones it takes `false` on are generated from
react-dom (`node scripts/react-dom-names.mjs > src/react-dom-names.mjs`; a test fails when they are out of date), and
the verdicts are checked against react-dom/server's markup and warnings.

Styled components, `css``` fragments and constants imported from other modules (`import * as Styled from './styled'`,
`<Styled.Container>`, `${trimVertical}` from a typography module) are read through `resolveModule(specifier,
importerFile) -> {file, source} | null`; each template is evaluated in the module that holds it, and its warnings carry
that module's file and line. `nodeModuleResolver()` (`veriss-react/resolve-node`) reads relative specifiers from the file
system with the usual extensions and index files; packages are not read. Without a resolver, an imported component is
Unknown and says so.

```js
import {nodeModuleResolver} from 'veriss-react/resolve-node';
analyzeReact(source, {pageCSS, viewport, theme, file: '/abs/Card.tsx', resolveModule: nodeModuleResolver(), selectors: true});
```

To check many files, or the same files again after edits, give one incremental store (`createSourceStore()` from
`veriss-adapter-core`, ADR-0032) as `store`, and resolve through it: each child's summary is then made once, and after
`store.refresh()` only the summaries of the modules that changed (and of the components that render them) are made
again. The results are those of a check without a store.

```js
import {createSourceStore} from 'veriss-adapter-core';
const store = createSourceStore();
analyzeReact(source, {pageCSS, viewport, file: '/abs/Page.tsx', store, resolveModule: nodeModuleResolver({store})});
```

Unknown: other components, `dangerouslySetInnerHTML`, dynamic `className`/`style` of other shapes, spreads other
than `stylex.props`, StyleX values that are not static literals, Linaria interpolations, early returns, more states
than `maxStates`.

Checks: `test/adapter.test.mjs` compares the expanded states with react-dom/server's markup (for StyleX, rendered
from StyleX's own compiler output); `e2e/layout-react.spec.mjs` lays the rendered states out in Chromium with
StyleX's compiled CSS and Linaria's nested templates and compares every box's position and size with the analysis.
