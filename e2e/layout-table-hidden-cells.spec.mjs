// A table with display: none cells, rows or row groups, always or in a part of the viewport range, is laid out as if they
// were not there: the next cell takes the column, and a hidden first row does not size the columns. Every rectangle the
// analysis decides is the browser's (packages/veriss/test/table-hidden-cells.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const narrow = '@media(max-width:600px)';
const hidden = ['', '.c:nth-child(3){display:none}', '.c:first-child{display:none}', '.c:nth-child(n+2){display:none}', 'thead{display:none}', 'tr:first-child{display:none}', '.a{display:none}', '.c{display:none}',
  `${narrow}{.c:nth-child(3){display:none}}`, `${narrow}{.c:nth-child(n+2){display:none}}`, `${narrow}{.c:first-child{display:none}}`, `${narrow}{thead{display:none}}`, `${narrow}{tr:last-child{display:none}}`,
  '@media(max-width:700px){.c:nth-child(3){display:none}}@media(max-width:600px){.c:nth-child(2){display:none}}', '.t{--d:table-cell}tbody{--d:none}.c:nth-child(2){display:var(--d)}',
  // What a row group sets decides its own rows only.
  'thead tr{display:none}thead{--w:80px}tbody{--w:150px}.c:first-child{width:var(--w)}', '.t{--h:40px}tbody{--h:60px}.c{height:40px}td:first-child{height:var(--h)}'];
const looks = ['', 'th:first-child{width:80px}', '.c:nth-child(3){width:90px}', 'th:first-child{width:50%}', '.t{border-collapse:collapse}.c{border-bottom:1px solid}', '.t{border-collapse:collapse}.c{border:2px solid}', '.t{border-spacing:6px}',
  '.c:nth-child(3) .k{height:60px}', '.c{vertical-align:top}.c:nth-child(3) .k{height:60px}', '.c:nth-child(2) .k{height:33px}.c{vertical-align:middle}'];
const tables = ['table-layout:fixed;width:300px', 'table-layout:fixed;width:100%', 'width:300px'];
const row = (tag, a = '') => `<tr><${tag} class="c${a}"><div class="k"></div></${tag}><${tag} class="c"><div class="k"></div></${tag}><${tag} class="c"><div class="k"></div></${tag}></tr>`;
const body = `<table class="t" aria-label="t"><thead>${row('th')}</thead><tbody>${row('td', ' a')}${row('td')}</tbody></table>`;
const cases = hidden.flatMap(hide => looks.flatMap(look => tables.map(table => ({hide, look, table, css: `*{margin:0;box-sizing:border-box}.t{border-spacing:0;${table}}.c{padding:6px 10px}.k{height:20px}${look}${hide}`}))));

for (const width of [500, 650, 800]) test(`hidden cells and rows of a table are laid out as in the browser at ${width}px`, async ({page, browserName}) => {
  await page.setViewportSize({width, height: 600});
  await page.setContent('<!doctype html><style>body{margin:0}</style><body></body>');
  const measured = await page.evaluate(({list, body}) => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
    // The path of each element, as the analysis names it. (A hidden one has no box: 0, 0, 0, 0.)
    const rects = (el, path, out) => { const r = el.getBoundingClientRect(); out[path] = [r.x, r.y, r.width, r.height]; [...el.children].forEach((c, i) => rects(c, `${path}/${i}`, out)); return out; };
    return list.map(css => { root.innerHTML = `<style>${css}</style>${body}`; return rects(root.querySelector('.t'), 'P/0/0', {}); });
  }, {list: cases.map(c => c.css), body});
  const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
  // (Chromium rounds a share of the width to 1/64px; WebKit splits collapsed lines in whole pixels.)
  const wrong = [], decided = new Set(); let compared = 0;
  cases.forEach(({css, hide, look, table}, i) => {
    const tolerance = browserName === 'webkit' && look.includes('collapse') ? 2 : 2 / 64 + 0.001;
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 400, max: 900, height: {min: 600, max: 600}}});
    for (const found of report.sizes) {
      const browser = measured[i][found.path];
      if (!found.rect || !browser || !found.range || width < found.range.min || width > found.range.max) continue;
      const predicted = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(found.rect[k].constant) + width * num(found.rect[k].coefficient));
      compared++; decided.add(hide);
      if (predicted.some((v, k) => Math.abs(v - browser[k]) > tolerance)) wrong.push(`${hide} | ${look} | ${table} | ${found.path}: ${predicted.map(v => +v.toFixed(2))} is ${browser.map(v => +v.toFixed(2))}`);
    }
  });
  console.log(`${width}px: ${compared} rectangles of ${cases.length} pages, ${decided.size} of ${hidden.length} ways to hide decided, ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(decided.size).toBeGreaterThan(11);
});
