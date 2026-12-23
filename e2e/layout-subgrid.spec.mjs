// The tracks a subgrid takes from its parent (subgrid.ts), on generated grids: gaps of its own, wider or narrower than
// the parent's, padding and borders on the shared axes, part of the parent's tracks, and a subgrid in a subgrid.
// A report has no rectangle for a subgrid's items, so the tracks it reports are compared with items, one in each track.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {random} from './support/generated-rects.mjs';

const pick = random(2), one = list => list[pick(list.length)];
const gap = (axis, inherited = true) => one([...inherited ? ['', `${axis}-gap:normal;`] : [], `${axis}-gap:${pick(24)}px;`, `${axis}-gap:${pick(12)}.5px;`]);
const edges = () => one(['', `padding:${pick(9)}px ${pick(12)}px ${pick(9)}px ${pick(12)}px;`, `border:${1 + pick(4)}px solid;padding-left:${pick(9)}px;`]);
const cases = Array.from({length: 400}, () => {
  const columns = Array.from({length: 2 + pick(3)}, () => one([`${40 + pick(60)}px`, 'minmax(0,1fr)', 'minmax(0,2fr)'])), rows = Array.from({length: 1 + pick(3)}, () => `${40 + pick(40)}px`);
  const inline = pick(4) > 0, block = !inline || pick(2) > 0, nested = pick(3) === 0;
  const span = n => { const start = 1 + pick(n), size = 1 + pick(n - start + 1); return [start, size]; };
  const [column, across] = span(columns.length), [row, down] = span(rows.length);
  const axes = () => `${inline ? 'grid-template-columns:subgrid;' + gap('column') : 'grid-template-columns:minmax(0,1fr);'}${block ? 'grid-template-rows:subgrid;' + gap('row') : 'grid-auto-rows:10px;'}`;
  // One item in each track, along the diagonal.
  const items = Array.from({length: Math.max(inline ? across : 1, block ? down : 1)}, (_, i) => `<i style="grid-area:${block ? Math.min(i, down - 1) + 1 : i + 1}/${inline ? Math.min(i, across - 1) + 1 : 1}"></i>`)
    .filter((item, i, all) => all.indexOf(item) === i).join('');
  return {
    css: '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}i{display:block;min-width:0}'
      + `.p{display:grid;${gap('column', false)}${gap('row', false)}grid-template-columns:${columns.join(' ')};grid-template-rows:${rows.join(' ')}}`
      + `.s{display:grid;min-width:0;grid-column:${column} / span ${across};grid-row:${row} / span ${down};${axes()}${edges()}}`
      + (nested ? `.n{display:grid;min-width:0;grid-column:1 / span ${inline ? across : 1};grid-row:1 / span ${block ? down : 1};${axes()}${edges()}}` : ''),
    html: `<div class="p"><div class="s">${nested ? `<div class="n">${items}</div>` : items}</div></div>`,
  };
});
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);

test('the tracks of generated subgrids', async ({page}) => {
  const widths = [420, 611, 900], differing = [], compared = {inline: 0, block: 0};
  await page.setContent('<!doctype html><html lang="en"><head><style></style></head><body></body></html>');
  for (const {css, html} of cases) {
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: widths[0], max: widths.at(-1), height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
    await page.evaluate(([css, html]) => { document.querySelector('style').textContent = css; document.body.innerHTML = html; }, [css, html]);
    for (const width of widths) {
      await page.setViewportSize({width, height: 600});
      for (const grid of (report.subgrids ?? []).filter(s => holds(s.range, width))) {
        // Each track's start (from the subgrid's border edge) and size.
        let at = num(grid.insets[0]);
        const model = grid.tracks.map(t => { const size = num(t.constant) + width * num(t.coefficient), track = [at, size]; at += size + num(grid.gap); return track; });
        const items = await page.evaluate(([path, axis]) => {
          let node = document.body; for (const i of path) node = node.children[i];
          const [start, size, line] = axis === 'inline' ? ['left', 'width', 'gridColumnStart'] : ['top', 'height', 'gridRowStart'], origin = node.getBoundingClientRect()[start];
          return [...node.children].filter(child => child.localName === 'i').map(child => { const r = child.getBoundingClientRect(); return [Number(getComputedStyle(child)[line]) - 1, r[start] - origin, r[size]]; });
        }, [grid.path.split('/').slice(2).map(Number), grid.axis]);
        for (const [index, ...browser] of items) {
          compared[grid.axis]++;
          if (browser.some((v, k) => Math.abs(v - model[index][k]) > 0.1)) differing.push({css, html, box: grid.box, axis: grid.axis, width, track: index, model: model[index], browser});
        }
      }
    }
  }
  expect(differing.slice(0, 3), `${differing.length} of ${JSON.stringify(compared)} tracks differ`).toEqual([]);
  expect(compared.inline).toBeGreaterThan(1000);
  expect(compared.block).toBeGreaterThan(1000);
});
