// Compares the rectangles of every box the analysis places with the browser's, on many generated pages.
import {analyzeHTML} from '../../packages/veriss/src/html.mjs';

export function random(seed) {
  return n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n); };
}
export const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
export const holds = (r, v) => !r || ((r.minInclusive === false ? v > r.min : v >= r.min) && (r.maxInclusive === false ? v < r.max : v <= r.max));
const height = 600, sides = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'];

/** The report of a page: css, and html as the body's content, at the widths' range and a fixed height. */
export const analyze = ({css, html}, widths) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css,
  viewport: {min: widths[0], max: widths.at(-1), height: {min: height, max: height}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});

/**
 * Runs measure(argument) in the browser on every page with an argument, at one width: resizing once a width and
 * measuring every page in one call, since both are slow in Firefox. pages: [{css, html, argument}].
 */
export async function measureAll(page, width, pages, measure) {
  await page.setViewportSize({width, height});
  await page.setContent('<!doctype html><html lang="en"><head><style></style></head><body></body></html>');
  return page.evaluate(([pages, source]) => {
    const measure = eval(`(${source})`);
    return pages.map(({css, html, argument}) => { document.querySelector('style').textContent = css; document.body.innerHTML = html; return measure(argument); });
  }, [pages, String(measure)]);
}

/** cases: [{css, html}]. Returns how many pages and boxes were compared, and what differs. */
export async function compareRects(page, cases, widths) {
  const differing = [], reports = cases.map(c => analyze(c, widths));
  let boxes = 0;
  for (const width of widths) {
    const pages = cases.map((c, i) => ({...c, rows: reports[i].sizes.filter(s => s.rect && holds(s.range, width) && holds(s.heightRange, height))})).filter(c => c.rows.length);
    const browser = await measureAll(page, width, pages.map(({css, html, rows}) => ({css, html, argument: rows.map(s => s.path.split('/').slice(2).map(Number))})),
      paths => paths.map(path => { let node = document.body; for (const i of path) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }));
    pages.forEach(({css, html, rows}, n) => rows.forEach((row, i) => {
      const model = sides.map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient) + height * num(row.rect[k].heightCoefficient));
      boxes++;
      // Browsers keep lengths in 1/64px (Firefox 1/60) and each rounds where it adds them.
      if (model.some((v, k) => Math.abs(v - browser[n][i][k]) > 0.1)) differing.push({css, html, box: row.box, width, model, browser: browser[n][i]});
    }));
  }
  return {boxes, differing, unknown: reports.filter(r => r.status === 'unknown').length};
}
