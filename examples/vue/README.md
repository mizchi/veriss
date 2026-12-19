# veriss-vue example

Vue 3 single-file components with realistic mistakes (`src/broken/`) and their fixes (`src/fixed/`), checked with
[`veriss-vue`](../../packages/vue-adapter/README.md). The walkthrough, in Japanese, is
[docs/guide/vue.md](../../docs/guide/vue.md). A whole app checked the same way is [`examples/vue-app/`](../vue-app/).

## Quick start

In your own project (`veriss-vue` is not on npm yet; until it is, depend on the package directory from git, as the
[root README](../../README.md#use-from-git) shows):

```sh
npm install -D veriss veriss-adapter-core veriss-vue
git ls-files -z -co --exclude-standard '*.vue' | xargs -0 npx veriss-vue --viewport 320-1280
```

In this repository (the example uses the workspace packages through `workspace:*`):

```sh
pnpm install
cd examples/vue
pnpm run check:broken   # exits 1: prints expected.txt
pnpm run check          # exits 0: no error, no warning
```

Both scripts pass `--images images.json` (the natural size of `/avatar.png`) and `--font Roboto=…` (the font file the
`PublishButton` label is measured with). Every finding is a line: `file:line  severity  CODE  message  [states]`
(`file:line:column` when the compiler gives a column), followed by `fix:`. `info` lines are what was not checked or
what was assumed; they are never a pass.

## The pairs

| Component | The mistake | Codes on the broken version |
|---|---|---|
| `ArticleMeta.vue` | a `<span>` that is never closed, which the SFC parser rejects | `E_ADAPTER_COMPILE` |
| `BookList.vue` | `.list :deep(.title)`: the list restyles the inside of its child `BookCard` | `E_SCOPE_ESCAPE` |
| `NavMenu.vue` | `<style module>` with `.menu > .link`, but the `<a :class="$style.link">` sits in an `<li>`, not directly in the list | `W_CSS_SELECTOR_RELATION` |
| `NoticeBar.vue` | a plain `<style>` (no `scoped`): `.title` restyles every `.title` on the page | `E_SCOPE_GLOBAL` |
| `ProductCard.vue` | `$style.titel`: a class the `<style module>` does not define, so the heading gets no class (and `.title` matches nothing) | `E_CSS_MODULE_CLASS`, `W_CSS_SELECTOR_UNMATCHED` |
| `ProfileCard.vue` | `width: 480px` on the card, and an `<img>` with a CSS width only | `E_LAYOUT_ITEM_SIZE`, `E_LAYOUT_PAGE_OVERFLOW`, `E_LAYOUT_IMAGE_UNRESERVED` |
| `PublishButton.vue` | a fixed `width: 80px` on a button whose label is declared one line (`data-text-one-line`) | `E_LAYOUT_CONTENT`, `W_LAYOUT_LONG_WORD` |
| `SaveStatus.vue` | a `v-if` status message that pushes the canvas down, against its `data-noshift` contract | `E_LAYOUT_NOSHIFT` |
| `SignupForm.vue` | a `<label>` next to the field but not tied to it | `E_A11Y_LABEL` |
| `TagList.vue` | `<li v-for>` inside a `<div>`, and an icon-only remove button | `E_A11Y_NAME`, `E_A11Y_LIST` |
| `ThemedPanel.vue` | `:global(.theme-dark .panel)`: the look depends on a class on the page | `E_SCOPE_ESCAPE`, `E_SCOPE_OUTSIDE`, `W_CSS_SELECTOR_RELATION` |
| `ToastMessage.vue` | `:global(.dark) .toast` in a `<style module>`: the same dependency on the page, from a CSS module | `E_SCOPE_ESCAPE`, `E_SCOPE_OUTSIDE`, `W_CSS_SELECTOR_RELATION` |

`<style module>` is read as a CSS module: the template's `$style.x` (or `name.x` for `<style module="name">`) gives
the element the module's class, and the module's rules are checked against the markup at their lines in the SFC.

`BookList.vue` renders `BookCard`, which is not in this example (the checker reads one file at a time and reports the
child as `U_VUE_COMPONENT`); the fixed list still styles `.card`, the class it writes on `<BookCard>`, because Vue puts
the parent's scope on a child's root element. [`examples/vue-app/`](../vue-app/) has a `BookCard` that owns its title.

`tests/examples.test.mjs` (in `pnpm test`) runs both scripts and holds `expected.txt` and this table to the real output.
