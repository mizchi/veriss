# veriss

Static verification of responsive CSS over the DOM: layout (every viewport width at once, symbolically), accessibility, and CSS mistakes that the browser silently ignores — without rendering a page or running application code. Each check that reports a warning is measured in Chromium, Firefox and WebKit (`e2e/`).

Unknown is never turned into success: what the model does not cover is reported as Unknown with its reason.

**What it checks**: [the rule catalog](https://mizchi.github.io/veriss/) (Japanese) groups every check by role, says what can and cannot be checked, and shows each role with a detected (NG) and a corrected (OK) example as veriss judges them.

[Replay an SPA navigation in the browser](https://mizchi.github.io/veriss/examples/#spa-skeleton) to compare footer movement and CLS with and without a packed skeleton at two viewport widths.

[Tune the NIGHT RELAY receiver](https://mizchi.github.io/veriss/examples/signal/) to see CSS keyframes checked at build time and the CLS and control positions measured during playback. [Open Signal Atlas](https://mizchi.github.io/veriss/examples/signal/patterns/) to scrub ten motion studies and compare their layout stability.

[Print a night courier route in PRISM PRESS](https://mizchi.github.io/veriss/examples/press/). This Svelte 5 app checks the two states of its print button and the decorative keyframes at build time. Select a destination on the signpost and punch a time on the ticket to move the parcel and ink its trail. Save a stamped proof, inspect the measured positions and CLS, or try a 12 px counterexample. [Source and development commands](examples/browser/press/README.md).

## Packages

| Package | Directory | |
| --- | --- | --- |
| `veriss` | `packages/veriss` | the core: HTML/box tree + CSS → layout, accessibility and CSS-mistake findings; Z3 verification; text metrics from font files |
| `veriss-adapter-core` | `packages/adapter-core` | shared component adapter: state expansion, analysis per state, lint findings |
| `veriss-react` | `packages/react-adapter` | React (JSX) with StyleX and Linaria |
| `veriss-vue` | `packages/vue-adapter` | Vue 3 SFC, with the `veriss-vue` CLI |
| `veriss-svelte` | `packages/svelte-adapter` | Svelte 5, with the `veriss-svelte` CLI |
| `veriss-linaria` | `packages/linaria` | Linaria (`css`` ` and `styled.tag`` `) through `veriss-react`, with the `veriss-linaria` CLI |

Users: [mizchi/isle](https://github.com/mizchi/isle) checks its components' layout contracts with `veriss`.

## Install

`veriss` (the core) is on npm. `veriss-adapter-core`, `veriss-react`, `veriss-svelte` and `veriss-linaria` are published
from the same tag at the same version. `veriss-vue` has the same version but is not on npm yet: its first version is
published by hand, and only then does the release workflow publish it (see `.github/workflows/release.yml`). Until
then, use it from git (below).

```sh
npm install veriss
npm install -D veriss-svelte    # npx veriss-svelte --viewport 320-1280 src/**/*.svelte
npm install -D veriss-linaria   # npx veriss-linaria --viewport 320-1280 src/**/*.tsx
npm install -D veriss-vue       # npx veriss-vue --viewport 320-1280 src/**/*.vue (once published)
```

The checkers' options and output are [docs/component-lint.md](docs/component-lint.md)'s; the exit status is 1 when any
error is reported. What changed between versions, and what to adjust when upgrading, is in [CHANGELOG.md](CHANGELOG.md).

[vlmkit](https://github.com/mizchi/vlmkit) runs it on rendered pages: `vlmkit check css <page>` hands veriss the DOM after the page's scripts ran and every stylesheet the page loaded.

## Quick Start

With Node.js 24 or later and `veriss` installed, save this as `check.mjs` and run `node check.mjs`.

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

The report is `violated` and identifies widths from 320px up to 360px, exclusive. See the [layout API and supported
CSS](docs/layout-checking.md) for more examples.

## Use from git

For an unreleased commit, or `veriss-vue` until it is on npm, depend on a package directory with pnpm
(`path:packages/vue-adapter` for `veriss-vue`):

```json
{ "dependencies": { "veriss": "github:mizchi/veriss#<commit>&path:packages/veriss" } }
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and the release workflow.

## Docs

- [CSS layout diff and witness-driven VRT](docs/layout-diff.md) · [interactive comparison](https://mizchi.github.io/veriss/examples/diff/)
- [Adopting the checkers](docs/guide/README.md) (Japanese) — install `veriss-svelte` / `veriss-vue` / `veriss-linaria`, read the output, wire it into CI, and follow the findings to correct structure; worked pairs in `examples/svelte/`, `examples/vue/` and `examples/linaria/`; a Vue 3 app checked end to end in `examples/vue-app/`
- [Rule catalog](https://mizchi.github.io/veriss/) (`docs/rule-catalog.md`) — the checks by role, with NG / OK examples
- `docs/critical-css.md` — critical CSS: the rules the first view needs on usual phones and PCs (`veriss/critical`)
- `docs/adr/0018-coordinate-subset.md` — the coordinate subset L1 of Grid and Flex as an independent Z3 reference (`models/layout/`)
- `docs/static-check-checklist.md` — every CSS×DOM pattern, how it was measured
- `docs/layout-checking.md` — the layout model and its subset
- `docs/adr/` — design decisions

## License

[MIT](LICENSE).
