# Changelog

All packages of the workspace are released together from one `v*` tag, at one version: `veriss`
(packages/veriss), `veriss-adapter-core`, `veriss-react`, `veriss-svelte`, `veriss-linaria` and `veriss-vue`
(`veriss-vue` is versioned with them but not on npm yet). `release.yml` takes the GitHub release notes from the
section below whose heading starts with `## <version>`.

Findings are part of the interface: a release that adds a rule, adds an Unknown code, or turns a decided result into
another one is a minor release while veriss is 0.x, even when the API only gains exports.

## 0.2.0 (unreleased)

Since 0.1.2: #80–#101, #107, #113, plus the open PRs listed under [Pending](#pending-open-prs-this-release-waits-for).
The API only gains exports; the findings change (new warnings, new Unknown codes, and results that flip between
`verified`, `violated` and `unknown`), hence 0.2.0.

### Migration notes

- **Peer ranges.** The checkers' peer ranges are `^0.2.0`. Install `veriss`, `veriss-adapter-core` and the checker you
  use at 0.2.0 together; `^0.1.x` does not include 0.2.0, so a dependent pinned to `^0.1.2` stays on 0.1.2 until it is
  bumped.
- **`verified` may become `unknown`.** New Unknown codes (`U_LAYOUT_ABSOLUTE_OVERHANG`, `U_LAYOUT_ROUNDING`,
  `U_A11Y_ORDER`, `U_SVG_BOUNDS`; pending: `U_A11Y_FRAME_OCCLUDED`, `U_A11Y_FRAME_INVISIBLE_BLOCKER`,
  `U_A11Y_CLIPPED`, `U_LAYOUT_TEXT_CLIPPED`, and `U_LAYOUT_BROWSER` for a text contract with no Firefox width under
  `ua: 'firefox'`) make some pages that used to be `verified` come out `unknown`. A CI step that asserts
  `status === 'verified'` should either accept `unknown` or list the codes it tolerates.
- **`unknown` may become decided.** Many former Unknowns are now decided (losing unmodeled declarations, flex automatic
  minimums, fit-content, `contain`, `clip-path`, `::-webkit-scrollbar`, …). A page that used to pass as `unknown`
  can now be `violated`.
- **Some errors are gone or renamed.** An absolute box that overhangs its containing block is no longer
  `E_LAYOUT_ABSOLUTE_START` / `_END` by itself; it is judged by its consequence (`E_LAYOUT_ABSOLUTE_CLIPPED`,
  `E_LAYOUT_ABSOLUTE_START` / `_END` only when unreachable or the scroll range grows by more than 24px, otherwise the
  warning `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH` or an exemption). Text overlaps that are occlusions move from
  `E_LAYOUT_TEXT_COLLISION` to `integrity.exempted`. Snapshot tests of findings will need updating.
- **UA profiles.** `ua: 'webkit'` and `ua: 'firefox'` are now platform-agnostic: a value the Linux and macOS builds
  disagree on is Unknown (`U_LAYOUT_BROWSER`). Use `webkit-linux` / `webkit-macos` / `firefox-linux` /
  `firefox-macos` to get the previous (Linux) or the macOS values.
- **Lint recommended set (pending #109, #114).** `W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE` and `W_CSS_STYLE_ATTRIBUTE_DROPPED`
  join the adapter-core recommended rules, so `veriss-svelte` / `veriss-react` / `veriss-linaria` / `veriss-vue` may
  report new warnings on unchanged code.
- **Style attributes (pending #114).** A `style` attribute is parsed as the browser parses it. Braces, nested rules and
  at-rules inside it no longer leak into the cascade, so a page that relied on that (by accident) lays out
  differently.

### Added

- `veriss/diff` and the `veriss diff <comparison.json>` CLI: the width intervals where a CSS change changes the layout
  of selected boxes, with reproducible witness widths and a check of candidate fixes (#98).
- `veriss/skeleton`, `veriss/skeleton/compact` and `applySkeleton` / `replace` in `veriss/runtime`: a
  framework-independent skeleton plan for an SPA outlet, generated from the static layout (#92, #93).
- `veriss/runtime` `observeLayoutShifts()` and `assertBudget()`; `extractCriticalCSS(html, {css, explain: true})`
  returns each kept rule's source position, enclosing at-rules and box paths (#89).
- `analyzeInlineSVG` in `veriss/html` (also `analyzeHTML(…, {inlineSVG})`): paint bounds against the viewBox or given
  rectangles (`E_SVG_BOUNDS` / `U_SVG_BOUNDS`), accessible names (`E_A11Y_SVG_NAME`) and Tab stops in hidden SVG
  (`E_A11Y_SVG_HIDDEN_FOCUS`) (#96).
- UA profiles `webkit-linux`, `webkit-macos`, `firefox-linux`, `firefox-macos`, accepted by `--ua`, `--resets`,
  `analyzeResetMatrix` and `--suggest-reset` (#81).
- `veriss-vue` brought to the other checkers' level: a CLI, `examples/vue`, `examples/vue-app` and a guide (#87). Not on
  npm until its first version is published by hand.
- `--page-css` can be given more than once (#88).
- New findings: `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH`, `U_LAYOUT_ABSOLUTE_OVERHANG` (#99), `U_A11Y_ORDER` (#80),
  `U_LAYOUT_ROUNDING` (a shortfall within 1/16px that the browsers' layout rounding may not draw; #83).
- `clickLook: true` on `E_A11Y_OCCLUDED` / `E_A11Y_INVISIBLE_BLOCKER` findings whose target is a `cursor: pointer`
  box with no role or focus (#99).

### Changed

- An absolute box's overhang is judged by its consequences against the nearest clipping ancestor (see Migration
  notes). `E_LAYOUT_ABSOLUTE_CLIPPED` is also reported when an ancestor of the containing block clips the box; the
  findings name `container` and `containingBlock` (#99).
- `cursor: pointer` boxes are occlusion targets like controls (#99).
- `E_LAYOUT_TEXT_COLLISION` follows paint order and glyph extents; occlusions are exempted with `reason: occlusion`
  (#99).
- `E_A11Y_TEXT_SPACING` reports only where the SC 1.4.12 overrides newly cut a text that fits at normal spacing (#99).
- A frame that is itself the covering layer of a click trap gives `U_A11Y_CLICK_TRAP` instead of
  `E_A11Y_CLICK_TRAP` (#99).
- An unmodeled declaration that loses the cascade no longer makes the layout Unknown (#99).
- `html, body { height: 100% }` with a longer page is the page scroll, not `E_LAYOUT_TRACKS` / a protrusion (#99).
- `E_LAYOUT_IMAGE_UNRESERVED` is not reported for an image alone in a box whose size does not follow it (#99).
- `ua: 'webkit'` / `ua: 'firefox'` are platform-agnostic (#81).
- `aspect-ratio` on a non-replaced inline box is `W_LAYOUT_DECLARATION_INERT` (#83).

### Fixed

- Component lint output: Linaria scope findings carry their line; classless elements are named `tag@path`; the line
  fallback skips comments; bare type selectors in `--page-css` are not `W_CSS_SELECTOR_UNMATCHED`; no `W_A11Y_ORDER`
  between zero-size siblings; block-flow shrink-to-fit wording (#80).
- Safe-subset fuzz findings in grid alignment with `max-width`, auto margins with padding and border, column flex with
  `min-height: 0`, and a WebKit-only absolute placement in a stretched flex container (#82).
- Vue: a class on a child component's tag is kept on its boundary; `E_SCOPE_*` on the rule's line; `<style
  lang="scss">` is `U_VUE_STYLE_LANG`; `W_LAYOUT_ROOT_FONT_FIXED` judges the font-size as written (#87).
- Svelte: ambiguous layout contracts with two focusable boxes and a layout-changing `:focus-visible`; literal-union
  props that are only compared; a scoped selector aimed into a child component is reported (#88).
- Critical CSS keeps SVG paint references, `:has()`-dependent backgrounds, empty cascade layers, and shadows /
  outlines / filters that reach the first view from below it (#90, #91).
- A flex item's `min-width` wins over a smaller `max-width` in §9.7 clamping (#101).

### Not in the packages

Pages demos and catalog (#93, #94, #95, #97, #100, #107, #113), CI and the fuzz dashboard (#83, #84, #85, #86), the
Svelte app example (#88), and the Lean reference for L1 stage 2 (#101).

### Pending: open PRs this release waits for

Not merged yet. Refresh this list, and move each entry into the sections above, before tagging.

- #102 fix(layout): the root's `overflow-y: auto` scrollbar narrows the page only where it shows. Removes false
  `E_LAYOUT_PROTRUSION` on body and its children under a classic scrollbar profile; a page whose scrollbar showing is
  undecided is `U_LAYOUT_SCROLLBAR`; the over-approximate `W_LAYOUT_VW_SCROLLBAR` on a page that fits is gone.
- #103 feat(a11y): an iframe is a covered side in the occlusion checks. New Unknowns `U_A11Y_FRAME_OCCLUDED` and
  `U_A11Y_FRAME_INVISIBLE_BLOCKER` (with `frame: true`) for a cover over a visible, non-inert iframe.
- #104 fix(a11y): earlier in-flow text paints over a later block's background (CSS 2 Appendix E). Fewer
  `E_A11Y_TEXT_OBSCURED` / `_START_OBSCURED` / `_LINE_OBSCURED` / `E_A11Y_FOCUS_OBSCURED`; a later flex item over
  earlier text is an occlusion, not `E_LAYOUT_TEXT_COLLISION`.
- #105 feat(layout): content-based automatic minimum for flex items with a px or `%` width. Former `U_LAYOUT_FLEX`
  rows are decided (a nowrap label row overflowing the page becomes `violated`); `overflow: hidden` items with
  `width: auto` are decided.
- #106 Paint-only Unknowns for `clip-path` / `clip`, `contain: layout | paint | content` modeled,
  `::-webkit-scrollbar` sized. New Unknowns `U_A11Y_CLIPPED` and `U_LAYOUT_TEXT_CLIPPED` (original code in `was`)
  replace whole-box Unknowns; `clip: rect(auto, auto, auto, auto)` clips nothing; each scrollbar profile is also
  analysed as `<name>+webkit-scrollbar`.
- #108 feat(rules): `W_LAYOUT_PERCENT_IMAGE_BROWSER_DEPENDENT` (F140) for a percentage-sized `<img>` in a
  shrink-to-fit flex or grid container, where WebKit differs from Chromium and Firefox.
- #109 feat(layout): `W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE` for an absolute box whose containing block is outside the
  scroll container that holds it, so it does not scroll with its row. Added to the lint recommended set.
- #110 fix(text): Firefox's text width under `ua: 'firefox'` (and `firefox-linux` / `firefox-macos`).
  `measureText` returns `firefox: {width, bound}`; text contracts carry `engines.firefox`. A measured contract with no
  Firefox width (CJK, or resolved by an older version) is `U_LAYOUT_BROWSER` under `ua: 'firefox'`. Default,
  Chromium and WebKit analyses are unchanged.
- #111 fix(a11y): `E_A11Y_SCROLL_END_COVERED`, the text Unknown of `U_A11Y_SCROLLED_COVER` and `W_A11Y_INERT_SHOWN`
  are judged against the content they hide (fewer false positives; `W_A11Y_INERT_SHOWN` is reported in one new case).
- #112 feat(layout): text-aligned lone inline-level boxes, `fit-content` with px `min-width` / `max-width`, and a px
  `flex-basis` with a px `width`: more Unknowns decided.
- #114 feat(html): `style` attributes parsed as the browser parses them. New warning `W_CSS_STYLE_ATTRIBUTE_DROPPED`
  (also in the lint recommended set); CSS-mistake notes from an attribute are reported with the selector `.a [style]`;
  `style="dynamic"` is static text; simple `fill` / `stroke` styles on SVG shapes are read.
- #116 perf(layout): an out-of-flow child's endings are deduplicated. Fixes the slowdown #99 introduced on pages with
  absolute scroll containers (a real-world page: ~250 s → ~7 s; ~25 s before #99). Findings unchanged apart from
  exact duplicate rows.
- #115 (`veriss/motion` `createMotionTrack`, plus Pages demos) is open as well; include it if it lands before the tag.

## 0.1.2 — 2026-11-28

`veriss`, `veriss-adapter-core`, `veriss-react`, `veriss-svelte` and `veriss-linaria` at 0.1.2 (the checkers' first
npm version), with internal peer ranges `^0.1.2`. Since 0.1.1: the checker packages and their CLI (#70), compile
errors as findings (#75), content-model rules and `--profile strict` (#72), the UA × reset matrix and `--resets`
(#73, #77), faster `data-text-max-length` (#74), the adoption guide and examples (#71, #76).

## 0.1.1 — 2026-11-28

F131 reads a `var()` shorthand as written (#65); negative px inline margins on blocks in block flow (#67, #58); the
img width/height attribute ratio is trusted only under `trustImageAttributes` (#68, #55).

## 0.1.0 — 2026-11-27

First npm release, as the unscoped `veriss` under the MIT license.
