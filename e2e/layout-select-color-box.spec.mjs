// #317: a drop-down <select> and an <input type="color"> with a definite width, against the browser: what the analysis
// passes stays in its container, and what it reports leaves it (or is narrower than its own padding and border).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const fields = {
  select: '<select class="i"><option>Solid</option><option>A much longer option</option></select>',
  grouped: '<select class="i"><optgroup label="Lines"><option>Solid</option></optgroup><hr><option>None</option></select>',
  color: '<input class="i" type="color">',
};
const layouts = ['display:flex', 'display:flex;flex-direction:column', '', 'display:grid', 'display:grid;grid-template-columns:minmax(0,1fr)', 'display:grid;justify-items:start'];
const widths = ['width:90px', 'width:30px', 'width:100%', 'flex:1;min-width:0', 'flex:1;min-width:60px', 'flex:none;width:70px', 'width:120px;max-width:40px', 'min-width:0', 'flex:1', ''];
const looks = ['', 'appearance:none', 'padding:0 14px', 'padding:0;border:0', 'padding:4px 20px 4px 8px;border:1px solid', 'background:#eee;border-radius:6px', 'font-size:30px', 'box-sizing:content-box;padding:8px;border:1px solid'];
for (const [name, field] of Object.entries(fields)) test(`${name}: the analysis agrees with the browser`, async ({page, browserName}) => {
  test.setTimeout(120_000);
  const wrong = [], decided = {verified: 0, violated: 0};
  await page.setViewportSize({width: 1000, height: 600});
  for (const layout of layouts) for (const width of widths) for (const look of looks) for (const size of [60, 200]) {
    const css = `body{margin:0}.w{width:${size}px;${layout}}.i{display:block;margin:0;padding:3px;border:1px solid;${look};${width}}`;
    const html = `<html lang="en"><body><div class="w">${field}</div></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, ua: browserName, viewport: {min: 1000, max: 1000}});
    if (report.status === 'unknown') continue;
    decided[report.status]++;
    await page.setContent(`<!doctype html>${html.replace('<body>', `<style>${css}</style><body>`)}`);
    const box = await page.evaluate(() => { const i = document.querySelector('.i').getBoundingClientRect(); return {over: i.right - document.querySelector('.w').getBoundingClientRect().right, width: i.width}; });
    const edges = report.diagnostics.some(d => d.code.startsWith('E_LAYOUT') && d.box === '.i' && Math.abs(d.witness?.required - box.width) < 0.01);
    if (report.status === 'verified' ? box.over > 0.05 : box.over <= 0.01 && !edges) wrong.push(`${layout} / ${width} / ${look} / ${size}px: ${report.status}, over by ${box.over}px in ${browserName}`);
  }
  expect(wrong).toEqual([]);
  expect(decided.verified).toBeGreaterThan(50);
  expect(decided.violated).toBeGreaterThan(20);
});
