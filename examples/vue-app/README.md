# Reading list (Vue 3) checked with veriss-vue

A one-page reading list built with Vite and Vue 3 single-file components: a root `App.vue` and six child components.
Every component is checked with [`veriss-vue`](../../packages/vue-adapter/README.md). The rendered page is checked in
Chromium against the intent in [INTENT.md](INTENT.md). [REPORT.md](REPORT.md) records each claim's verdict with its
screenshot, the findings fixed, the mutants tried and the friction met using
[the Vue guide](../../docs/guide/vue.md) (Japanese).

```
src/
  page.css                  the page around the components (imported by main.js, passed to the checker)
  App.vue                   layout; the list or the empty state below controls that hold still (data-noshift)
  components/
    AppHeader.vue           title + unread badge                       .row  .title
    AddForm.vue             label, input, Add button                    .row         .button
    FilterTabs.vue          All / Unread / Read segmented control
    BookList.vue            the card grid; styles BookCard's root through class="card"
    BookCard.vue            title, author, tag chips, toggle button     .row  .title .button
    EmptyState.vue          the message when the filter has nothing     .row  .title .button
```

`.row`, `.title` and `.button` are defined differently in three or four components on purpose: `<style scoped>` keeps
them apart, and the visual check asserts it from computed styles.

## Run it

```sh
pnpm install                 # at the repository root
cd examples/vue-app
pnpm run check               # veriss-vue on every component: 0 error(s), 0 warning(s), exit 0
pnpm dev                     # the app on http://localhost:5173
pnpm build && node visual.mjs   # Chromium: every INTENT.md claim measured at 320/768/1280, screenshots/ rewritten
```

`check` passes `--page-css src/page.css` (the same file `main.js` imports) and `--font system-ui=…roboto-variable.ttf`:
the page uses the `system-ui` stack, which has no file, so Roboto stands in to measure text. Widths are then Roboto's,
not the OS font's: a few px off, which the visual check covers. `tests/examples.test.mjs` runs `check` in `pnpm test`
(CI). `visual.mjs` needs Playwright's Chromium (`npx playwright install chromium`) and is run by hand.
