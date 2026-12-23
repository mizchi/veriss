// Compares the rectangles of every box the analysis places with the browser's, on many generated pages.
import {analyzeHTML} from '../../packages/veriss/src/html.mjs';

export function random(seed) {
  return n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n); };
}
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, v) => !r || ((r.minInclusive === false ? v > r.min : v >= r.min) && (r.maxInclusive === false ? v < r.max : v <= r.max));
const height = 600, sides = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'];

/** cases: [{css, html}], html being the body's content. Returns how many pages and boxes were compared, and what differs. */
export async function compareRects(page, cases, widths) {
  const differing = [], messages = {};
  let pages = 0, boxes = 0, unknown = 0;
  await page.setContent('<!doctype html><html lang="en"><head><style></style></head><body></body></html>');
  for (const {css, html} of cases) {
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: widths[0], max: widths.at(-1), height: {min: height, max: height}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
    if (report.status === 'unknown') { unknown++; const m = report.diagnostics.find(d => d.severity === 'unknown')?.message.replace(/\d+/g, 'N').slice(0, 90); messages[m] = (messages[m] ?? 0) + 1; }
    else pages++;
    const rows = report.sizes.filter(s => s.rect);
    if (!rows.length) continue;
    await page.evaluate(([css, html]) => { document.querySelector('style').textContent = css; document.body.innerHTML = html; }, [css, html]);
    for (const width of widths) {
      const here = rows.filter(s => holds(s.range, width) && holds(s.heightRange, height));
      if (!here.length) continue;
      await page.setViewportSize({width, height});
      const browser = await page.evaluate(paths => paths.map(path => { let node = document.body; for (const i of path) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), here.map(s => s.path.split('/').slice(2).map(Number)));
      here.forEach((row, i) => {
        const model = sides.map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient) + height * num(row.rect[k].heightCoefficient));
        boxes++;
        // Browsers keep lengths in 1/64px (Firefox 1/60) and each rounds where it adds them.
        if (model.some((v, k) => Math.abs(v - browser[i][k]) > 0.1)) differing.push({css, html, box: row.box, width, model, browser: browser[i]});
      });
    }
  }
  return {pages, boxes, unknown, messages, differing};
}
