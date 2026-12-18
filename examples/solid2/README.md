# Solid 2.0 with veriss-solid

`veriss-solid` reads a component as Solid 2.0's when it imports `@solidjs/web`, when the `solid-js` next to it is 2.x,
or when it is given `{solid: 2}` ([packages/solid-adapter](../../packages/solid-adapter/README.md#solid-20)).

`test/` holds the checks that this reading is Solid 2.0's: `fixtures/Panel.tsx` is expanded into its states, and each
state is compared with what Solid 2.0's server render (`babel-preset-solid` 2 with `generate: 'ssr'`, then
`@solidjs/web`'s `renderToString`) gives for the same props. The attributes 2.0 writes differently from 1.x, and the
1.x APIs it removed, are checked the same way. They live here because `@solidjs/web` needs `solid-js` 2, which cannot
sit next to the `solid-js` 1.x that `packages/solid-adapter`'s own tests render with.

```sh
pnpm --filter veriss-example-solid2 test
```
