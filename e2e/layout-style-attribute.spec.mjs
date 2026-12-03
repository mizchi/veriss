// Style attributes through the HTML adapter: the static rectangles (affine in the viewport) evaluated at sample sizes
// and compared with the browser, for layouts whose sizes come from style attributes — element-attached declarations
// against the sheet (selectors, layers, !important), custom properties, and what the browser drops from a style
// attribute (braces, rules, at-rules, invalid values). Browser rendering is not used to accept source.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {styleDeclarations} from '../packages/veriss/src/layout/style-attribute.mjs';
import {applyBrowserBaseline} from './support/browser-baseline.mjs';
test.beforeEach(({}, testInfo) => applyBrowserBaseline(testInfo));

const reset = '*{box-sizing:border-box;margin:0;padding:0}';
const cases = [
  {name: 'sizes from style attributes in a grid and a flex row',
    html: '<main class="g" style="row-gap: 6px; padding: 0 12px"><div class="a" style="block-size: 30px"></div><div class="row" style="display: flex; column-gap: 8px"><div style="flex: none; inline-size: 48px; block-size: 20px"></div><div style="flex: 1 1 0; min-inline-size: 0; block-size: 24px"></div><div style="width: 25%; height: 10px; flex-shrink: 0"></div></div></main>',
    css: '.g{display:grid;grid-template-columns:minmax(0,1fr)}'},
  {name: 'style attributes against selectors, layers and !important',
    html: '<main class="g"><div class="a" style="block-size: 30px"></div><div class="b" id="b" style="block-size: 31px; inline-size: 50%"></div><div class="c" style="block-size: 10px !important"></div><div class="d" style="block-size: 11px !important"></div><div class="e" style="inline-size: 120px"></div></main>',
    css: '@layer base{.a{block-size:80px !important}.d{block-size:41px !important}}.g{display:grid;grid-template-columns:minmax(0,1fr);row-gap:2px}#b{block-size:70px;inline-size:10px}.a{block-size:60px}.c{block-size:40px !important}.e{block-size:12px;inline-size:150px !important}'},
  {name: 'custom properties defined in style attributes and read by the sheet',
    html: '<main class="g" style="--h: 33px; --w: 40px"><div class="a" style="--w: 120px"></div><div class="b"></div><div class="c" style="block-size: var(--h); inline-size: calc(var(--w) * 2)"></div></main>',
    css: '.g{display:grid;grid-template-columns:minmax(0,1fr)}.a,.b{inline-size:var(--w);block-size:var(--h)}'},
  {name: 'braces, rules and at-rules in a style attribute are dropped',
    html: '<main class="g"><div class="a" style="block-size:10px}.b{block-size:99px"></div><div class="b"></div>'
      + '<div class="c" style="block-size: 11px; @media (min-width: 1px){block-size: 99px} inline-size: 40px"></div>'
      + '<div class="d" style="block-size: 12px; &amp;:hover{block-size: 50px} inline-size: 40px"></div>'
      + '<div class="e" style="block-size: 13px; &amp; .x{block-size: 50px}; inline-size: 40px"></div>'
      + '<div class="f" style="block-size: 14px; {inline-size: 40px}; block-size: 18px"></div>'
      + '<div class="h" style="dynamic"></div></main>',
    css: '.g{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start}.a,.b,.c,.d,.e,.f,.h{block-size:20px;inline-size:60px}'},
  {name: 'invalid values, url(), strings, entities and comments in a style attribute',
    html: '<main class="g"><div class="a" style="block-size: 12; inline-size: 40px"></div><div class="b" style="block-size: 14px !imprtant"></div>'
      + '<div class="c" style="background-image: url(&quot;a;b}.png&quot;); block-size: 15px"></div><div class="d" style="background: url(a;b) no-repeat; block-size: 16px"></div>'
      + '<div class="e" style="content: \'}\'; block-size&#58; 17px"></div><div class="f" style="block-size: 12px; /* x */ inline-size: 40px"></div><div class="h" style="block-size: 13px; /* x"></div></main>',
    css: '.g{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start}.a,.b,.c,.d,.e,.f,.h{block-size:20px;inline-size:60px}'},
];
const evaluate = (affine, width, height) => {
  const value = text => { const [n, d = '1'] = text.split('/'); return Number(n) / Number(d); };
  return value(affine.coefficient) * width + value(affine.heightCoefficient ?? '0') * height + value(affine.constant);
};
const inside = (range, value) => (range.minInclusive === false ? value > range.min : value >= range.min) && (range.maxInclusive === false ? value < range.max : value <= range.max);

for (const sample of cases) {
  test(`${sample.name}: model rectangles match the browser`, async ({page}) => {
    const css = reset + sample.css;
    const report = analyzeHTML(sample.html, {name: 'Case', css, viewport: {min: 200, max: 900, height: {min: 300, max: 600}}});
    expect(report.status, JSON.stringify(report.diagnostics)).toBe('verified');
    let compared = 0;
    for (const [width, height] of [[200, 300], [321, 400], [480, 450], [777, 600]]) {
      await page.setViewportSize({width, height});
      await page.setContent(`<!doctype html><style>html,body{margin:0}${css}</style>${sample.html}`);
      const rows = report.sizes.filter(row => row.rect && inside(row.range, width) && (!row.heightRange || inside(row.heightRange, height)) && !row.box.includes('::') && row.path.split('/').slice(1).every(seg => /^\d+$/.test(seg)));
      for (const row of rows) {
        const indices = row.path.split('/').slice(1).map(Number);
        const rect = await page.evaluate(indices => {
          let node = document.querySelector('body > *');
          for (const index of indices) node = node.children[index];
          const r = node.getBoundingClientRect();
          return {x: r.left, y: r.top, width: r.width, height: r.height};
        }, indices);
        const expected = {x: evaluate(row.rect.inlineStart, width, height), y: evaluate(row.rect.blockStart, width, height),
          width: evaluate(row.rect.inlineSize, width, height), height: evaluate(row.rect.blockSize, width, height)};
        for (const key of ['x', 'y', 'width', 'height']) expect(Math.abs(rect[key] - expected[key]), `${row.path} ${key} at ${width}×${height}: browser ${rect[key]} model ${expected[key]}`).toBeLessThanOrEqual(1 / 64 + 1e-9);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(16);
  });
}

// What the browser keeps of each style attribute (el.style) is what the model keeps, declaration by declaration.
test('the declarations kept from a style attribute are the ones the browser keeps', async ({page}) => {
  const attributes = ['block-size:10px}.b{block-size:99px', 'block-size:10px} inline-size:40px', 'block-size: 11px; @media (min-width: 1px){block-size: 99px} inline-size: 40px',
    '@media (min-width:1px){block-size:99px} block-size:11px', 'block-size: 12px; &:hover{block-size: 50px} inline-size: 40px', 'block-size: 13px; & .x{block-size: 50px}; inline-size: 40px',
    'block-size: 14px; {inline-size: 40px}; block-size: 18px', 'dynamic', 'block-size: 12px; /* x', 'block-size: 12px; /* x */ inline-size: 40px', 'block-size: 1zz; inline-size: 40px',
    'block-size: 13px ! important; inline-size: 40px', 'content: "}"; block-size: 16px', 'inline-size: calc(10px + 2px', 'content: "a', 'inline-size: 10px; width: calc(1px })'];
  await page.setContent('<!doctype html><div></div>');
  for (const attribute of attributes) {
    const browser = await page.evaluate(attribute => { const el = document.querySelector('div'); el.setAttribute('style', attribute); return [...el.style].sort(); }, attribute);
    // Every kept declaration here is a longhand the browser takes (1zz is kept by the parse and dropped by the value
    // check, as in a stylesheet).
    const model = [...new Set(styleDeclarations(attribute).declarations.filter(d => !/1zz/.test(d.value)).map(d => d.property))].sort();
    expect(model, attribute).toEqual([...new Set(browser)]);
  }
});
