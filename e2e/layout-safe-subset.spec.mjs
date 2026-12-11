// examples/safe-subset against the browsers: each component server-rendered by Svelte, placed as its host declares
// (fit: a flex row body; fill: a block body; fill <min> <max>: the viewport set to widths in that range), with the
// font file the analysis measured with, and every box the analysis decides compared at several widths.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeSvelte} from '../packages/svelte-adapter/src/index.mjs';
import {renderSSR} from '../packages/svelte-adapter/test/ssr.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fontFile = new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url);
const fonts = {Roboto: {file: fontFile.pathname}};
const fontFace = `@font-face{font-family:Roboto;src:url(data:font/ttf;base64,${readFileSync(fontFile).toString('base64')})}`;
const pageCSS = '*{box-sizing:border-box;margin:0}';
const placement = {fill: 'body{display:block}', fit: 'body{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:flex-start;justify-content:flex-start}'};
// The host each example declares, and the widths compared (in its range, or around its breakpoints).
const examples = {
  Button: {host: 'fit', widths: [320, 800]},
  // The tags are dynamic text bounded to 16 printable characters: rendered as the widest such string ('@' × 16), whose
  // width the analysis bounds from above.
  TagList: {host: 'fit', widths: [320, 800], props: {each: '@'.repeat(16)}, bounds: {'.tag': 8, '.text': 8, '.tags': 16}},
  Field: {host: 'fill', widths: [240, 360, 480]},
  // The title is dynamic text the analysis renders (and assumes the size of) as '…'.
  MediaCard: {host: 'fill', widths: [300, 470, 640], props: {title: '…'}},
  SidebarLayout: {host: 'fill', widths: [320, 767, 768, 1280]},
  // From 320px (the lint's default): narrower, the nav overflows from a width that moves with the text (Unknown). The
  // scrollbars are overlay ones, as the lint takes them; in this range the nav does not overflow.
  AppHeader: {host: 'fill', widths: [320, 480, 800, 1280], min: 320},
  // Dynamic text bounded by max-length, rendered as the widest such string; where a box takes its width from it, the
  // analysis bounds that width from above (bounds, as for TagList).
  Breadcrumbs: {host: 'fill', widths: [320, 480, 800], min: 320, props: {each: '@'.repeat(16)}, bounds: {'.step': 8, '.link': 8, span: 8}},
  Tabs: {host: 'fill', widths: [320, 480, 800], min: 320},
  Pagination: {host: 'fit', widths: [320, 800], min: 320, props: {each: 888}, bounds: {span: 2}},
  DataTable: {host: 'fill', widths: [320, 480, 800, 1280], min: 320},
  Dialog: {host: 'fill', widths: [288, 344, 400]},
  CardGrid: {host: 'fill', widths: [320, 480, 800, 1280], min: 320, props: {each: '@'.repeat(20)}},
};
const value = ({coefficient, constant}, w) => { const n = t => t.includes('/') ? Number(t.split('/')[0]) / Number(t.split('/')[1]) : Number(t); return n(coefficient) * w + n(constant); };
const propsOf = (choices, {each = 'item', ...props} = {}) => ({...props, ...Object.fromEntries(Object.entries(choices).map(([k, v]) => k.startsWith('#each ') ? [k.slice(6), Array.from({length: v}, () => each)] : [k, v]))});
const tabLabels = ['Overview', 'Activity', 'Settings'];
// A size row holds over its width range (and height range): the rows that hold at w.
const within = (range, w) => !range || ((range.minInclusive ? w >= range.min : w > range.min) && (range.maxInclusive ? w <= range.max : w < range.max));

// TagList renders every count its items allow (0 to 8): nine states analysed and compared, past the default 30s in CI.
test.setTimeout(180_000);
for (const [name, {host, widths, props, bounds = {}, min = 240}] of Object.entries(examples)) {
  test(`${name}: the boxes the analysis decides, placed as its host (${host}) says, agree with the browser`, async ({page}) => {
    const source = readFileSync(new URL(`../examples/safe-subset/svelte/${name}.svelte`, import.meta.url), 'utf8');
    const textMetrics = await loadTextMetrics({fonts});
    const report = analyzeSvelte(source, {pageCSS, viewport: {min, max: 1280, height: {min: 600, max: 900}}, assumeText: true, textMetrics, fonts, eachCounts: [0, 2], scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
    let compared = 0, worst = 0;
    const selectedTabs = new Set();
    for (const state of report.states) {
      let stateProps = propsOf(state.choices, props);
      if (name === 'Tabs') {
        // The analyzer treats each equality as a separate boolean. Only one option can be selected by the public prop.
        const selected = tabLabels.filter(label => state.choices[`selected === '${label}'`]);
        if (selected.length !== 1) continue;
        stateProps = {selected: selected[0]};
        selectedTabs.add(stateProps.selected);
      }
      if (name === 'DataTable') {
        const role = ['Owner', 'Editor'].find(label => state.choices[`row.role === '${label}'`]) ?? 'Viewer';
        stateProps = {rows: Array.from({length: state.choices['#each rows']}, () => ({name: '@'.repeat(16), role}))};
      }
      const {html, css} = await renderSSR(source, stateProps);
      await page.setContent(`<!doctype html><html lang="en"><head><style>${fontFace}${pageCSS}${placement[host]}${css}</style></head><body>${html}</body></html>`);
      await page.evaluate(() => document.fonts.ready);
      if (name === 'Tabs') await expect(page.locator('[role=tab][aria-selected=true]')).toHaveText(stateProps.selected);
      if (name === 'DataTable') expect(await page.locator('tbody .role').allTextContents()).toEqual(stateProps.rows.map(row => row.role));
      const all = state.report.sizes.filter(r => r.rect && /^Component\/0\/\d/.test(r.path) && !/__text/.test(r.box));
      for (const w of widths) {
        if (w < state.report.scope.viewport.min || w > state.report.scope.viewport.max) continue;
        await page.setViewportSize({width: w, height: 700});
        const rows = all.filter(r => within(r.range, w) && within(r.heightRange, 700));
        const measured = await page.evaluate(paths => paths.map(path => {
          let el = document.body;
          for (const i of path.split('/').slice(2).map(Number)) el = el?.children[i];
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {width: r.width, height: r.height};
        }), rows.map(r => r.path));
        rows.forEach((row, k) => {
          const got = measured[k];
          expect(got, `${JSON.stringify(state.choices)} ${row.box} (${row.path}) exists`).not.toBeNull();
          for (const [axis, key] of [['inlineSize', 'width'], ['blockSize', 'height']]) {
            const want = value(row.rect[axis], w), slack = axis === 'inlineSize' ? bounds[row.box.split(/(?=[.#[:@])/)[0]] : undefined, bound = slack !== undefined;
            // A bounded width: the browser's is at most the bound. The bound adds a pair allowance per character, so it is
            // loose (measured: 5.2px for 16 '@' at 14px in all three browsers, twice that for the row of two tags); more
            // than the slack given would mean a wrong bound.
            if (bound) { expect(got[key], `${row.box} ${key} at ${w}px`).toBeLessThanOrEqual(want + 1 / 64); expect(want - got[key], `${row.box} ${key} at ${w}px: bound ${want}, browser ${got[key]}`).toBeLessThanOrEqual(slack); compared++; continue; }
            const diff = Math.abs(got[key] - want);
            worst = Math.max(worst, diff);
            // Text widths are bounds from the font file: a browser may set the text up to a unit narrower.
            expect(diff, `${JSON.stringify(state.choices)} ${row.box} ${key} at ${w}px: analysis ${want}, browser ${got[key]}`).toBeLessThanOrEqual(1);
            compared++;
          }
        });
      }
    }
    if (name === 'Tabs') expect([...selectedTabs].sort()).toEqual([...tabLabels].sort());
    expect(compared).toBeGreaterThan(10);
    test.info().annotations.push({type: 'compared', description: `${compared} sizes, largest difference ${worst.toFixed(3)}px`});
  });
}
