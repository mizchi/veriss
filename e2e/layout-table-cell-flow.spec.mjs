// What a table cell holds is laid out as in any block container (blocks whose margins collapse, pills on their line), and
// placed by the cell's vertical-align. Every rectangle the analysis decides is the browser's
// (packages/veriss/test/table-cell-flow.test.mjs).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../packages/veriss/src/html.ts';
import {loadTextMetrics} from '../packages/veriss/src/text-node.ts';

const file = new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(file).toString('base64')})}`;
const k = '<div class="k"></div>', pill = '<span class="pill">Blocked</span>', block = '<div class="text">Blocked</div>';
const holds = {
  blocks: k + k, 'margins of siblings': '<div class="k my"></div><div class="k my"></div>', 'a margin through a block': '<div><div class="k my"></div></div>', 'text with margins': '<div class="text my">Blocked</div>',
  'a pill': pill, 'two pills': `${pill} ${pill}`, 'an inline-flex pill': '<span class="flex"><span class="item">Blocked</span></span>', 'a pill after a block': k + pill, 'a pill before a block': pill + k, 'a pill in a block': `<div>${pill}</div>`,
  text: block, 'text in a px height': '<div class="text h">Blocked</div>', 'text in a block of a px height': `<div class="h">${block}</div>`, 'a column': '<div class="column"><span class="item">Blocked</span><span class="item">Blocked</span></div>',
  'a margin and a minimum height': '<div class="min"><div class="k my"></div></div>', 'a margin in a container': '<div class="container"><div class="k my"></div></div>', 'a margin in aligned content': '<div class="aligned"><div class="k my"></div></div>', 'a raised block': '<div class="k min"></div>', 'generated text': '<div class="k before"></div>', 'a list item': '<div class="k li"></div>',
  'an empty block in a block': '<div class="h"><div class="k"></div></div>', 'an input': '<input class="input" aria-label="i">', 'an empty inline-block': '<span class="empty"></span>',
};
const aligns = {'': '', top: 'td{vertical-align:top}', middle: 'td{vertical-align:middle}', bottom: 'td{vertical-align:bottom}', baseline: 'td{vertical-align:baseline}', 'first baseline': 'td{vertical-align:middle}td:first-child{vertical-align:baseline}', right: 'td{vertical-align:top;text-align:right}', center: 'td{vertical-align:baseline;text-align:center}'};
const others = {empty: '', tall: '<div class="tall"></div>', pill, block, spanned: null};
const lines = {'': '', lines: '.t{border-collapse:collapse}td{border-bottom:1px solid}'};
const css = '*{margin:0;box-sizing:border-box}.root{font-family:Roboto;font-weight:400;font-size:16px;line-height:24px}.t{border-spacing:0;table-layout:fixed;width:100%}td{padding:16px 20px;font-size:14px;line-height:21px}.k{height:20px}.tall{height:70px}.my{margin:8px 0 12px}'
  + '.pill{display:inline-block;padding:6px 10px}.flex{display:inline-flex;align-items:center;padding:6px 10px}.item{display:block}.text{padding:3px 0}.h{height:50px}.column{display:flex;flex-direction:column;gap:4px}.input{display:block;width:50px;height:20px;appearance:none;border:0;padding:0}.empty{display:inline-block;width:40px;height:24px}.min{min-height:60px}.container{container-type:inline-size}.aligned{align-content:center}.before{width:40px}.before::before{content:"x"}.li{display:list-item}';
const contract = {text: {font: {family: 'Roboto', size: 14, lineHeight: 21, weight: 400}, content: 'Blocked'}, wrap: 'one-line'};
const table = (held, other) => `<table class="t" aria-label="t"><tbody><tr><td${other === null ? ' rowspan="2"' : ''}>${held}</td><td>${other ?? k}</td></tr><tr>${other === null ? '' : `<td>${k}</td>`}<td>${k}</td></tr></tbody></table>`;
const cases = Object.entries(holds).flatMap(([name, held]) => Object.entries(aligns).flatMap(([align, a]) => Object.entries(others).flatMap(([other, o]) => Object.entries(lines).map(([line, l]) => ({name: `${name} | ${align} | ${other} | ${line}`, held: name, line, html: `<div class="root">${table(held, o)}</div>`, css: css + a + l})))));

let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(file)}}}); });

test('the content of a table cell is laid out as in the browser', async ({page, browserName}) => {
  test.setTimeout(120_000);
  const width = 600;
  await page.setViewportSize({width, height: 600});
  await page.setContent(`<!doctype html><style>${face}body{margin:0;font-family:Roboto}</style><body>x</body>`);
  const measured = await page.evaluate(async list => {
    await document.fonts.load('14px Roboto');
    document.body.textContent = '';
    const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
    const rects = (el, path, out) => { const r = el.getBoundingClientRect(); out[path] = [r.x, r.y, r.width, r.height]; [...el.children].forEach((c, i) => rects(c, `${path}/${i}`, out)); return out; };
    return list.map(({html, css}) => { root.innerHTML = `<style>${css}</style>${html}`; return rects(root.querySelector('.root'), 'P/0/0', {}); });
  }, cases.map(({html, css}) => ({html, css})));
  const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
  const wrong = [], decided = new Set(); let compared = 0;
  cases.forEach(({name, held, line, html, css}, i) => {
    const boxes = Object.fromEntries(['pill', 'item', 'text'].filter(c => html.includes(`class="${c}`)).map(c => [`.${c}`, contract]));
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css, block: true, boxes, viewport: {min: 500, max: 700, height: {min: 600, max: 600}}}));
    // (Text is up to 1/4px wider in Firefox; WebKit splits collapsed lines in whole pixels.)
    const tolerance = browserName === 'webkit' && line ? 2 : 0.27;
    for (const found of report.sizes) {
      const browser = measured[i][found.path];
      if (!found.rect || !browser || !found.path.startsWith('P/0/0/0') || width < found.range.min || width > found.range.max) continue;
      const predicted = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(key => num(found.rect[key].constant) + width * num(found.rect[key].coefficient));
      compared++; decided.add(held);
      if (predicted.some((v, n) => Math.abs(v - browser[n]) > tolerance)) wrong.push(`${name} | ${found.path}: ${predicted.map(v => +v.toFixed(2))} is ${browser.map(v => +v.toFixed(2))}`);
    }
  });
  console.log(`${compared} rectangles of ${cases.length} tables, ${decided.size} of ${Object.keys(holds).length} contents decided, ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(decided.size).toBeGreaterThan(14);
});
