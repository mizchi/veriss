// A percentage width (min-width, max-width) of an item in a column flex container is that part of the container, whatever
// the item's margins. Every rectangle the analysis decides is the browser's
// (packages/veriss/test/flex-column-percentage-margin.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const items = ['<div class="c"></div>', '<div class="c"><div class="k"></div></div>', '<input class="c" aria-label="a">', '<img class="c" alt="a" width="80" height="40">'];
const widths = ['width:100%', 'width:50%', 'width:calc(50% + 10px)', 'width:auto', 'width:auto;max-width:50%', 'width:auto;max-width:100%', 'width:100%;max-width:90%', 'width:20px;min-width:50%', 'width:300px;max-width:100%', 'width:50%;box-sizing:content-box'];
const margins = ['0', '0 7px', '0 0 0 7px', '0 7px 0 0', '5px 7px', '0 auto', '0 0 0 auto'];
const parents = ['', 'align-items:center', 'align-items:flex-start', 'align-items:flex-end', 'height:90px', 'padding:0 9px', 'width:60%', 'flex-wrap:wrap', 'flex-direction:row', 'display:grid', 'display:block'];

test('a percentage width in a column flex container is laid out as in the browser', async ({page}) => {
  const cases = items.flatMap(item => widths.flatMap(width => margins.flatMap(margin => parents.map(parent => ({item, width, margin, parent,
    css: `*{margin:0;box-sizing:border-box}.f{display:flex;flex-direction:column;width:200px;${parent}}.c{display:block;height:20px;padding:0 3px;border:1px solid;font:14px/18px serif;${width};margin:${margin}}.k{height:4px;width:50%}`,
    body: `<div class="f">${item}</div>`})))));
  await page.setViewportSize({width: 500, height: 600});
  await page.setContent('<!doctype html><style>body{margin:0}</style><body></body>');
  const measured = await page.evaluate(list => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
    return list.map(({css, body}) => { root.innerHTML = `<style>${css}</style>${body}`; const [f, c] = ['.f', '.c'].map(k => root.querySelector(k).getBoundingClientRect());
      return {sticksOut: c.right > f.right + 0.02 || c.left < f.left - 0.02, rects: Object.fromEntries(['.f', '.c', '.k'].map(k => { const r = root.querySelector(k)?.getBoundingClientRect(); return [k, r && [r.x, r.y, r.width, r.height]]; }))}; });
  }, cases.map(({css, body}) => ({css, body})));
  const wrong = []; let compared = 0, overflowing = 0;
  cases.forEach(({css, body, ...c}, i) => {
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 500, max: 500, height: {min: 600, max: 600}}});
    const named = `${c.item} | ${c.width} | ${c.margin} | ${c.parent}`;
    for (const [box, browser] of Object.entries(measured[i].rects)) {
      const row = browser && report.sizes.find(s => s.box === box && s.rect); if (!row) continue;
      const predicted = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + 500 * num(row.rect[k].coefficient));
      compared++;
      if (predicted.some((v, k) => Math.abs(v - browser[k]) > 0.02)) wrong.push(`${named} | ${box}: ${predicted} is ${browser}`);
    }
    // (The end margin alone may stick out: it hides nothing.)
    if (measured[i].sticksOut) { overflowing++; if (report.status === 'verified') wrong.push(`${named} is verified and sticks out`); }
  });
  console.log(`${compared} rectangles of ${cases.length} pages (${overflowing} stick out), ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(compared).toBeGreaterThan(1500);
});
