// scroll-padding / scroll-margin in rem and calc() of rem and px (packages/veriss/test/scroll-padding-lengths.test.mjs):
// the px the analysis folds them to is the browsers' computed value, in Chromium, Firefox and WebKit, with the root's
// font size the default or set in px. On the root element itself WebKit resolves rem against the initial font size.
import {test, expect} from '@playwright/test';
import {parseLayoutCSS, computeStyle, setRootFontSize, foldScrollLengths} from '../packages/veriss/src/layout/css.mjs';
import {q} from '../packages/veriss/src/layout/linear.mjs';

const cases = [
  {root: '', css: 'html{scroll-padding-top:calc(2.5rem + 20px)}.t{scroll-margin-top:3.75rem}'},
  {root: 'html{font-size:10px}', css: 'html{scroll-padding-top:calc(3.5rem + 0.25rem)}.t{scroll-margin-top:calc(1.5rem - 2px)}'},
  {root: 'html{font-size:18px}', css: 'html{scroll-padding:1.25rem 0 calc(2rem + 1px)}.t{scroll-margin-block-start:0.5rem}'},
];
for (const [i, c] of cases.entries()) test(`scroll lengths in rem fold to the computed px (case ${i})`, async ({page}) => {
  await page.setContent(`<!doctype html><html lang="en"><head><style>${c.root}${c.css}</style></head><body><div class="t"></div></body></html>`);
  const browser = await page.evaluate(() => {
    const h = getComputedStyle(document.documentElement), t = getComputedStyle(document.querySelector('.t'));
    return {size: parseFloat(h.fontSize), padding: [h.scrollPaddingTop, h.scrollPaddingBottom], margin: t.scrollMarginTop};
  });
  const {rules} = parseLayoutCSS([{css: c.root + c.css, file: 'case'}], () => {});
  const root = q(String(browser.size));
  setRootFontSize(root);
  try {
    const t = computeStyle(rules, {tag: 'div', classes: ['t'], children: []}, () => true);
    // Unset or auto (scroll-padding) and 0 all scroll by nothing.
    const px = v => v === undefined || v === 'auto' || v === '0' || v === '0px' ? '0px' : v;
    expect(px(t['scroll-margin-top'])).toEqual(px(browser.margin));
    // The root's own: WebKit takes rem as the initial font size (16px) there, so the engine folds them only on a root
    // at that size.
    if (browser.size === 16) {
      const html = foldScrollLengths(computeStyle(rules, {tag: 'html', classes: [], children: []}, () => true), root);
      expect([px(html['scroll-padding-top']), px(html['scroll-padding-bottom'])]).toEqual(browser.padding.map(px));
    }
  } finally { setRootFontSize(null); }
});
