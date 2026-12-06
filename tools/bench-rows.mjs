#!/usr/bin/env node
// How the analysis time grows with repeated rows (#12, #56): a column of checkbox rows, each row with its own classes
// as CSS-in-JS output has, so the rules grow with the boxes. Prints one JSON line per row count.
//
//   node tools/bench-rows.mjs [--a11y] [--repeat N] 100 200 400
//
// --a11y turns on accessibility and integrity. Each count is analysed --repeat times (default 1); the fastest is kept.
import { pathToFileURL } from 'node:url';
import { analyzeHTML } from '../packages/veriss/src/html.mjs';

export const rows = n => {
  let html = '<main><div class="v0"><div class="v1">To do</div><div class="v2">';
  let css = '*{box-sizing:border-box;margin:0;padding:0}html{overflow:hidden;color:#1d2230;background:#fff;font:400 14px/20px Arial,sans-serif}body{display:block}'
    + '.v0{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:14px}.v1{font:700 18px/26px Arial,sans-serif;white-space:nowrap;flex:none;width:48px}'
    + '.v2{display:flex;flex-direction:column;align-items:flex-start;gap:4px;flex:none;align-self:stretch}main{display:block;background:#fff}';
  const boxes = { '.v1': { minInlineSize: 48, maxInlineSize: 48, intrinsicBlockSize: 26, wrap: 'nowrap' } };
  for (let i = 0; i < n; i++) {
    html += `<div class="r${i}" role="checkbox" aria-checked="false" tabindex="0"><div class="r${i}-i"></div><div class="r${i}-l">Task ${i}</div></div>`;
    css += `.r${i}{display:flex;align-items:center;gap:8px;height:26px;flex:none;width:68px}.r${i}-i{flex:none;width:18px;height:18px;background:#c9ced9}.r${i}-l{flex:none;font:400 14px/20px Arial,sans-serif;white-space:nowrap}`;
    boxes[`.r${i}-l`] = { minInlineSize: 42, maxInlineSize: 42, intrinsicBlockSize: 20, wrap: 'nowrap' };
  }
  return { html: `${html}</div></div></main>`, css, boxes };
};
export const viewport = { min: 252, max: 900, height: { min: 300, max: 1200 } };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const a11y = args.includes('--a11y');
  const repeatAt = args.indexOf('--repeat'), repeat = repeatAt >= 0 ? Number(args[repeatAt + 1]) : 1;
  if (!Number.isInteger(repeat) || repeat < 1) { console.error('--repeat takes a positive integer'); process.exit(2); }
  const counts = args.filter((a, i) => /^\d+$/.test(a) && (repeatAt < 0 || i !== repeatAt + 1)).map(Number);
  for (const n of counts.length ? counts : [100, 200, 400]) {
    const { html, css, boxes } = rows(n);
    let best = Infinity, report;
    for (let k = 0; k < repeat; k++) {
      const started = performance.now();
      report = analyzeHTML(html, { name: 'rows', css, boxes, viewport, accessibility: a11y, integrity: a11y });
      best = Math.min(best, performance.now() - started);
    }
    console.log(JSON.stringify({ rows: n, a11y, ms: Math.round(best), status: report.status, limit: report.diagnostics.some(d => d.code === 'U_LAYOUT_LIMIT') }));
  }
}
