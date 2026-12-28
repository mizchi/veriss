// The min-content contribution of a control or an image with a percentage width is its padding and border (CSS Sizing 3
// §5.2.2), whatever its default width, which differs between browsers. Every width the analysis decides is the browser's
// (packages/veriss/test/percentage-control-minimum.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const uri = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='40'/%3E";
const input = type => `<input class="c" type="${type}" aria-label="a">`;
const elements = [...['text', 'search', 'email', 'password', 'tel', 'url', 'number', 'date', 'checkbox', 'range', 'color'].map(input),
  '<select class="c" aria-label="a"><option>a long option text</option></select>', '<textarea class="c" aria-label="a"></textarea>', `<img class="c" alt="a" src="${uri}">`, `<img class="c" alt="a" width="80" height="40" src="${uri}">`,
  '<canvas class="c" width="80" height="40"></canvas>', `<img class="c" alt="a" width="300" height="40" src="${uri}">`, '<img class="c" alt="a" width="300" height="40">', '<img class="c" alt="a" width="300" height="40" src="">'];
const widths = ['width:100%', 'width:50%', 'width:min(30px,100%)', 'width:calc(50% + 30px)', 'width:100%;min-width:40px', 'width:100%;max-width:6px', 'width:100%;max-width:100%', 'width:200px;max-width:100%', 'max-width:100%',
  'width:100%;box-sizing:content-box', 'width:100%;margin:0 7px', 'width:100%;overflow:hidden', 'width:100%;appearance:none', 'width:100%;aspect-ratio:2', 'width:100%;padding:12px 14px 12px 42px;border:1px solid', 'width:100%;padding:0;border:0', 'width:100%;flex:none', 'width:100%;flex:1'];
const parents = ['', '.i{display:flex}', '.i{display:flex;flex-direction:column}', '.i{display:grid}', '.i{display:contents}', '.g{display:flex}.i{width:150px}.z{flex:none;width:10px;height:5px}',
  // Columns that would grow to the content, in a container narrower than it.
  ...['none', 'auto auto', 'min-content 1fr'].flatMap(columns => ['', '.i{display:grid}'].map(inner => `.g{width:60px;grid-template-columns:${columns}}${inner}`))];
const widest = ['', '<div class="w"></div>'];

test('a control or an image with a percentage width widens a column as in the browser', async ({page}) => {
  const cases = elements.flatMap(element => widths.flatMap(width => parents.flatMap(parent => widest.map(after => {
    const css = `*{margin:0;box-sizing:border-box}.g{display:grid;grid-template-columns:1fr;width:10px}.c{display:block;height:50px;padding:3px 5px;border:2px solid;font:14px/20px serif;${width}}.w{height:5px;width:45px}${parent}`;
    const body = `<div class="g"><div class="i">${element}${after}</div><div class="z"></div></div>`;
    return {css, body, element, width, parent, after};
  }))));
  await page.setContent('<!doctype html><body></body>');
  const measured = await page.evaluate(list => {
    const host = document.body.appendChild(document.createElement('div')), root = host.attachShadow({mode: 'open'});
    return list.map(({css, body}) => { root.innerHTML = `<style>${css}</style>${body}`; return Object.fromEntries(['.i', '.c'].map(k => [k, root.querySelector(k).getBoundingClientRect().width])); });
  }, cases.map(({css, body}) => ({css, body})));
  const wrong = []; let compared = 0;
  cases.forEach(({css, body, element, width, parent, after}, i) => {
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 500, max: 500, height: {min: 600, max: 600}}});
    for (const box of ['.i', '.c']) {
      const row = report.sizes.find(s => s.box === box && s.rect); if (!row) continue;
      // (A native select is narrower than its own padding in WebKit: another matter.)
      if (box === '.c' && element.startsWith('<select') && width.includes('max-width:6px')) continue;
      const [n, d = '1'] = String(row.rect.inlineSize.constant).split('/'), predicted = Number(n) / Number(d);
      compared++;
      if (Math.abs(predicted - measured[i][box]) > 0.02) wrong.push(`${element.slice(0, 32)} | ${width} | ${parent} | ${after ? 'w' : '-'} | ${box}: ${predicted} is ${measured[i][box]}`);
    }
  });
  console.log(`${compared} widths of ${cases.length} pages, ${wrong.length} wrong`);
  expect(wrong.slice(0, 20)).toEqual([]);
  expect(compared).toBeGreaterThan(1000);
});
