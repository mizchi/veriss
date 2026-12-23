// The width distribution of automatic tables (auto-table.ts) on generated columns: px, percentage and auto, with exact
// content widths (two inline boxes: the wider is the min-content width, their sum the max-content width).
import {test, expect} from '@playwright/test';
import {autoTableColumns, autoTableMaxContent, clampPercents} from '../packages/veriss/src/layout/auto-table.ts';
import {number, q} from '../packages/veriss/src/layout/linear.ts';
import {random} from './support/generated-rects.mjs';

test('column widths of generated automatic tables', async ({page}, {project}) => {
  test.skip(project.name === 'webkit', 'WebKit shares the room of auto columns in another way (see layout-auto-table-percent.spec.mjs)');
  const pick = random(4), one = list => list[pick(list.length)], widths = [20, 75, 130, 200, 333, 600, 1000];
  const tables = Array.from({length: 1500}, () => Array.from({length: 1 + pick(4)}, () => { const min = 1 + pick(60), kind = pick(3); return {min, more: pick(2) ? pick(min + 1) : 0, ...(kind === 1 ? {px: 1 + pick(150)} : kind === 2 ? {percent: one([5, 10, 12.5, 20, 25, 30, 40, 50, 60, 70, 100])} : {})}; }))
    // (A column left at 0% by the cap is Unknown in the analysis.)
    .map(columns => ({columns, percents: clampPercents(columns.map(c => c.percent === undefined ? null : q(c.percent)))})).filter(t => t.columns.every((c, i) => c.percent === undefined || t.percents[i]));
  await page.setContent('<!doctype html><style>table{border-spacing:0}td{padding:0;font-size:0;box-sizing:border-box}i{display:inline-block;height:5px}</style><div id="d" style="width:3000px"></div>');
  const browser = await page.evaluate(([tables, widths]) => tables.map(({columns}) => {
    const d = document.querySelector('#d');
    d.innerHTML = `<table><tr>${columns.map(c => `<td style="${c.px ? `width:${c.px}px` : c.percent ? `width:${c.percent}%` : ''}"><i style="width:${c.min}px"></i>${c.more ? ` <i style="width:${c.more}px"></i>` : ''}</td>`).join('')}</tr></table>`;
    const table = d.firstChild, shrunk = table.getBoundingClientRect().width;
    return {shrunk, rows: widths.map(width => { table.style.width = `${width}px`; return [...table.rows[0].cells].map(cell => cell.getBoundingClientRect().width); })};
  }), [tables, widths]);
  const differing = []; let compared = 0;
  tables.forEach(({columns, percents}, t) => {
    const model = columns.map((c, i) => ({min: q(c.min), max: q(c.min + c.more), ...(c.px ? {fixed: q(Math.max(c.px, c.min))} : {}), ...(percents[i] ? {percent: percents[i]} : {})}));
    const most = autoTableMaxContent(model), shrunk = Math.min(3000, most ? number(most) : 3000);
    if (Math.abs(shrunk - browser[t].shrunk) > 0.1) differing.push({columns, shrunk, browser: browser[t].shrunk});
    const pieces = autoTableColumns(model);
    widths.forEach((width, w) => {
      const piece = pieces.find(p => (!p.from || number(p.from) <= width) && (!p.to || width < number(p.to)));
      if (piece.unknown) return;
      compared++;
      const values = piece.values.map(v => number(v.a) * width + number(v.b));
      if (values.some((v, i) => Math.abs(v - browser[t].rows[w][i]) > 0.1)) differing.push({columns, width, model: values, browser: browser[t].rows[w]});
    });
  });
  expect(differing.slice(0, 3), `${differing.length} of ${compared} differ`).toEqual([]);
  expect(compared).toBeGreaterThan(5000);
});
