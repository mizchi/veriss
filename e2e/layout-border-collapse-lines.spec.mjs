// border-collapse: collapse where the lines differ: each shared line is the widest border on it, half in each cell. Every
// rectangle the analysis decides is Chromium's and Firefox's; WebKit splits a line in whole pixels, so its boxes are up to
// half a pixel off per line (tables are modeled as Chromium lays them out; docs/css-baseline.md)
// (packages/veriss/test/border-collapse.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const borders = ['.c{border-bottom:1px solid}', '.c{border-bottom:1px solid}tr:last-child .c{border-bottom:none}', '.c{border-bottom:1px solid}tbody tr:last-child .c{border-bottom:0}', '.c{border-bottom:3px solid}', '.c{border-top:1px solid}',
  'th{border-bottom:2px solid}td{border-bottom:1px solid}', 'th{border-bottom:2px solid}', '.c{border-bottom:3px solid;border-top:2px solid}', '.c{border-bottom:1px solid;border-top:4px solid}', 'tr{border-bottom:1px solid}', 'tr{border-top:3px solid}.c{border-bottom:1px solid}',
  'tr{border:2px solid}', 'tbody tr{border-bottom:1px solid}', '.t{border-top:1px solid}.c{border-bottom:1px solid}', '.t{border:1px solid}', '.t{border:3px solid}.c{border-bottom:1px solid}', '.t{border-bottom:5px solid}tr{border-bottom:1px solid}',
  '.c{border-right:1px solid}', '.c{border-left:2px solid}', '.c{border:1px solid}.c:first-child{border-left-width:2px}', '.c{border-right:1px solid}.c:last-child{border-right:none}', '.c{border:1px solid}.t .c{border-top-width:0}', '.c{border:1px solid}tr{border:2px solid}',
  '.c{border:1px solid}', '.c:first-child{border-bottom:1px solid}', '.a{border:4px solid}', '.c{border-bottom:1px solid}tr:last-child .c{border-top:hidden}', '.c{border-bottom:1px solid}.c:nth-child(3){border-bottom:2px solid;display:none}',
  // Widths set on an ancestor part, and parts that are not shown.
  '.t{--b:1px}tr{--b:8px}.c{border-bottom:var(--b) solid}', '.t{--b:1px}tbody{--b:6px}.c{border-bottom:var(--b) solid}', 'thead{display:none}thead tr{border-bottom:9px solid}.c{border-bottom:1px solid}',
  '.c{border-bottom:1px solid}tbody tr:first-child{display:none;border-top:10px solid}', '.c{border-bottom:1px solid}@media(min-width:450px){tr:last-child{display:none}tr:last-child .c{border:9px solid}}'];
const tables = ['table-layout:fixed;width:300px', 'table-layout:fixed;width:100%', 'width:300px', 'table-layout:fixed;width:300px;box-sizing:content-box', 'table-layout:fixed;width:300px;direction:rtl', 'table-layout:fixed;width:300px;padding:9px;border-spacing:5px'];
const extras = ['', '.c:nth-child(n+3){display:none}', '.a .k{height:50px}', '.c{padding:0}', '.c{height:40px;vertical-align:middle}', '.c:first-child{width:80px}', 'tr{height:45px}', '.c{box-sizing:content-box}'];
const parents = ['', 'display:flex;flex-direction:column', 'display:grid', 'overflow:auto;padding:4px'];
const row = (tag, a = '') => `<tr><${tag} class="c${a}"><div class="k"></div></${tag}><${tag} class="c"><div class="k"></div></${tag}><${tag} class="c"><div class="k"></div></${tag}></tr>`;

test('collapsed lines of different widths are laid out as in the browser', async ({page, browserName}) => {
  const cases = borders.flatMap(border => tables.flatMap(table => extras.flatMap(extra => parents.map(parent => ({border, table, extra, parent,
    css: `*{margin:0;box-sizing:border-box}.p{width:400px;${parent}}.t{border-collapse:collapse;${table}}.c{padding:6px 10px}.k{height:20px}${border}${extra}`}))))
    .filter((_, i) => i % 3 === borders.indexOf(border) % 3));
  const body = `<div class="p"><table class="t" aria-label="t"><thead>${row('th')}</thead><tbody>${row('td', ' a')}${row('td')}</tbody></table></div>`;
  await page.setViewportSize({width: 500, height: 600});
  await page.setContent('<!doctype html><style>body{margin:0}</style><body></body>');
  const measured = await page.evaluate(({list, body}) => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
    // The path of each element below body, as the analysis names it.
    const rects = (el, path, out) => { const r = el.getBoundingClientRect(); out[path] = [r.x, r.y, r.width, r.height]; [...el.children].forEach((c, i) => rects(c, `${path}/${i}`, out)); return out; };
    return list.map(css => { root.innerHTML = `<style>${css}</style>${body}`; return rects(root.querySelector('.p'), 'P/0/0', {}); });
  }, {list: cases.map(c => c.css), body});
  const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
  // Chromium rounds a share of the width to 1/64px.
  const tolerance = browserName === 'webkit' ? 2 : 2 / 64 + 0.001;
  const wrong = [], decided = new Set(); let compared = 0;
  cases.forEach(({css, border, table, extra, parent}, i) => {
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 500, max: 500, height: {min: 600, max: 600}}});
    // (Not about the lines: Firefox puts a right-to-left table that is a grid item at the right of its area, and WebKit
    // sizes a content-box collapsed table by its border box.)
    if ((browserName === 'firefox' && table.includes('rtl') && parent === 'display:grid') || (browserName === 'webkit' && table.includes('content-box'))) return;
    const [tableX, , tableWidth] = measured[i]['P/0/0/0'];
    for (const [path, at] of Object.entries(measured[i])) {
      // (Places inside a right-to-left table are reported from its inline start, the right edge.)
      const browser = table.includes('rtl') && path.startsWith('P/0/0/0/') ? [2 * tableX + tableWidth - at[0] - at[2], ...at.slice(1)] : at;
      const found = report.sizes.find(s => s.path === path && s.rect); if (!found) continue;
      const predicted = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(found.rect[k].constant) + 500 * num(found.rect[k].coefficient));
      compared++; decided.add(border);
      if (predicted.some((v, k) => Math.abs(v - browser[k]) > tolerance)) wrong.push(`${border} | ${table} | ${extra} | ${parent} | ${path}: ${predicted.map(v => +v.toFixed(2))} is ${browser.map(v => +v.toFixed(2))}`);
    }
  });
  console.log(`${compared} rectangles of ${cases.length} pages, ${decided.size} of ${borders.length} borders decided, ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(decided.size).toBeGreaterThan(20);
});
