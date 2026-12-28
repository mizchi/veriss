// Which elements a ::before or ::after rule selects: where the browser generates text anywhere on the page the analysis
// does not verify the page without it, and where it generates none the rule changes nothing
// (packages/veriss/test/pseudo-element-selectors.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const k = '<div class="k"></div>';
const pages = {
  blocks: `<div class="r"><div class="a">${k}</div><div class="b" title="q">${k}</div><div class="b"></div></div>`,
  list: `<ul class="r"><li class="a">${k}</li><li class="b">${k}</li><li class="b">${k}</li></ul>`,
  table: `<table class="r" aria-label="t"><tbody><tr class="a"><td>${k}</td><td>${k}</td></tr><tr class="b"><td>${k}</td><td>${k}</td></tr></tbody></table>`,
  flex: `<div class="r flex"><div class="a">${k}</div><div class="b">${k}</div></div>`,
};
const subjects = ['.a', '.b', 'li', 'td', '.r', '.r > *', 'div'];
const places = ['', ':first-child', ':last-child', ':only-child', ':nth-child(2)', ':nth-child(odd)', ':nth-last-child(2)', ':nth-child(1 of .b)', ':first-of-type', ':nth-of-type(2)', ':not(:last-child)', ':not(:first-child)', ':empty', ':not(:empty)', ':has(.k)', ':has(+ .b)', ':is(:nth-child(2))', ':where(.a + .b)', ':not(.a ~ .b)'];
const selectors = [...subjects.flatMap(subject => places.map(place => subject + place)), '.a + .b', '.a ~ .b', '.b + .b', '.b + .a', 'li + li', 'td + td', 'tr:first-child td:last-child', '.a:first-child > .k', '.a + .b .k'];
const css = '*{margin:0;padding:0}.k{height:20px}ul{list-style:none}.r.flex{display:flex}.r.flex>*{width:100px}table.r{border-spacing:0;table-layout:fixed;width:300px}td{vertical-align:top}';
const cases = Object.entries(pages).flatMap(([page, html]) => selectors.flatMap(selector => ['before', 'after'].map(kind => ({name: `${page} | ${selector}::${kind}`, html, kind, css: `${css}${selector}::${kind}{content:"x"}`}))));

test('generated text is found on the elements the browser generates it on', async ({page}) => {
  test.setTimeout(120_000);
  await page.setContent('<!doctype html><body></body>');
  const generated = await page.evaluate(list => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({mode: 'open'});
    // (Not a <style> element: it would be a sibling of the page's.)
    const sheet = new CSSStyleSheet(); root.adoptedStyleSheets = [sheet];
    return list.map(({html, css, kind}) => { sheet.replaceSync(css); root.innerHTML = html; return [...root.querySelectorAll('.r, .r *')].filter(e => !['none', 'normal'].includes(getComputedStyle(e, `::${kind}`).content)).length; });
  }, cases);
  const wrong = []; let found = 0, none = 0;
  cases.forEach(({name, html, css}, i) => {
    const {status} = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css, block: true, viewport: {min: 500, max: 500, height: {min: 600, max: 600}}});
    if (generated[i]) found++; else none++;
    if ((status === 'verified') === Boolean(generated[i])) wrong.push(`${name}: ${status}, generated on ${generated[i]} elements`);
  });
  console.log(`${cases.length} rules: ${found} generate text, ${none} do not, ${wrong.length} wrong`);
  expect(wrong.slice(0, 25)).toEqual([]);
  expect(Math.min(found, none)).toBeGreaterThan(50);
});
