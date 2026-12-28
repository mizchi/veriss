// The columns of an automatic table sized by what their cells hold (text, pills, stacks and rows of text, px boxes), from
// widths near its minimum to far above its maximum: every rectangle the analysis decides is the browser's
// (packages/veriss/test/table-content-columns.test.mjs).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../packages/veriss/src/html.ts';
import {loadTextMetrics} from '../packages/veriss/src/text-node.ts';

const file = fileURLToPath(new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(file).toString('base64')})}`;
const texts = {p: 'Blocked', q: 'In progress', s: 'Billing export stalls', u: 'Priority account', v: '42m', w: 'Aki Tan'};
const text = c => `<td class="${c}">${texts[c]}</td>`, item = c => `<span class="item ${c}">${texts[c]}</span>`;
const pill = c => `<td><span class="pill ${c}">${texts[c]}</span></td>`, block = c => `<td><div class="item ${c}">${texts[c]}</div></td>`, nested = c => `<td><div><div class="item ${c}">${texts[c]}</div></div></td>`;
const column = (c, d) => `<td><div class="column">${item(c)}${item(d)}</div></td>`, row = c => `<td><div class="row"><span class="avatar"></span>${item(c)}</div></td>`, box = '<td><div class="box"></div></td>', none = '<td></td>';
const tables = {
  text: [[text('p'), text('s'), text('v')]], 'text and a pill': [[text('s'), pill('p')]], 'a data table': [[column('s', 'u'), pill('p'), text('v')], [column('w', 'u'), pill('q'), text('v')]], blocks: [[block('s'), block('q')]],
  'two rows': [[text('v'), pill('p')], [block('s'), none]], 'a row of items': [[row('w'), text('q')]], 'a px box': [[box, text('s')]], 'nested blocks': [[nested('s'), pill('p'), none]], 'three texts': [[text('s'), text('u'), text('q')]], 'one text': [[block('s'), block('s')]],
};
const looks = {'': '', lines: '.t{border-collapse:collapse}td{border-bottom:1px solid}', spacing: '.t{border-spacing:6px}', 'a px column': 'td:last-child{width:120px}', 'a % column': 'td:first-child{width:40%}', middle: 'td{vertical-align:middle}', 'an outer line': '.t{border-collapse:collapse;border:1px solid}', 'a max-width': '.t{max-width:290px}'};
const css = '*{margin:0;box-sizing:border-box}.root{font-family:Roboto;font-weight:400;font-size:14px;line-height:21px}.t{border-spacing:0}td{padding:6px 10px;vertical-align:top;font-size:14px;line-height:21px}.pill{display:inline-block;padding:3px 8px;white-space:nowrap}.item{display:block}.column{display:flex;flex-direction:column;gap:4px}.row{display:flex;gap:10px}.avatar{flex:none;width:32px;height:32px}.box{width:40px;height:20px}';
const cases = Object.entries(tables).flatMap(([name, rows]) => Object.entries(looks).flatMap(([look, l]) => ['100%', 'auto'].map(size => ({name: `${name} | ${look} | ${size}`, table: name, look, css: `${css}.t{width:${size}}${l}`, html: `<div class="root"><table class="t" aria-label="t"><tbody>${rows.map(cells => `<tr>${cells.join('')}</tr>`).join('')}</tbody></table></div>`}))));

let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file}}}); });

for (const width of [172, 205, 223, 247, 268, 300, 360, 480, 700]) test(`content-sized columns are as wide as in the browser at ${width}px`, async ({page, browserName}) => {
  await page.setContent(`<!doctype html><style>${face}body{margin:0;font-family:Roboto}</style><body>x</body>`);
  await page.evaluate(() => document.fonts.load('14px Roboto'));
  const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
  const wrong = [], decided = new Set(); let compared = 0;
  {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(list => {
      document.body.textContent = '';
      const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
      const rects = (el, path, out) => { const r = el.getBoundingClientRect(); out[path] = [r.x, r.y, r.width, r.height]; [...el.children].forEach((c, i) => rects(c, `${path}/${i}`, out)); return out; };
      return list.map(({html, css}) => { root.innerHTML = `<style>${css}</style>${html}`; return rects(root.querySelector('.root'), 'P/0/0', {}); });
    }, cases.map(({html, css}) => ({html, css})));
    cases.forEach(({name, table, look, html, css}, i) => {
      const boxes = Object.fromEntries(Object.entries(texts).filter(([c]) => new RegExp(`class="(?:\\w+ )?${c}"`).test(html)).map(([c, content]) => [`.${c}`, {text: {font: {family: 'Roboto', size: 14, lineHeight: 21, weight: 400}, content}, wrap: html.includes(`pill ${c}"`) ? 'nowrap' : 'normal'}]));
      const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css, block: true, boxes, viewport: {min: width, max: width, height: {min: 600, max: 600}}}));
      // (Text is up to 1/4px wider in Firefox and WebKit, and a table whose 40% column holds it 5/2 times that; WebKit splits collapsed lines in whole pixels.)
      const tolerance = browserName === 'webkit' && look.includes('line') ? 2 : 0.8;
      for (const found of report.sizes) {
        const browser = measured[i][found.path];
        if (!found.rect || !browser || !found.path.startsWith('P/0/0/0')) continue;
        const predicted = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(key => num(found.rect[key].constant) + width * num(found.rect[key].coefficient));
        compared++; decided.add(table);
        if (predicted.some((v, n) => Math.abs(v - browser[n]) > tolerance)) wrong.push(`${name} at ${width}px | ${found.path}: ${predicted.map(v => +v.toFixed(2))} is ${browser.map(v => +v.toFixed(2))}`);
      }
    });
  }
  console.log(`${width}px: ${compared} rectangles of ${cases.length} tables, ${decided.size} of ${Object.keys(tables).length} contents decided, ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(decided.size).toBeGreaterThan(width > 300 ? 9 : 4);
});
