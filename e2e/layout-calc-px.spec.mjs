// #60: calc() of px lengths and numbers folds to the px constant each browser computes, clamped to 0 where the property
// takes no negative length (packages/veriss/src/layout/calc-px.mjs). Each case is compared with getComputedStyle of
// the longhand; the cases the fold leaves alone (10px / 3, a % term) must stay unfolded.
import {test, expect} from '@playwright/test';
import {foldPxCalc} from '../packages/veriss/src/layout/calc-px.mjs';

const cases = [
  ['margin-left', 'calc(8px * -1)'], ['margin-top', 'calc(-1 * 8px)'], ['margin-left', 'calc(10px / 4 + 2px)'], ['margin-left', 'calc((4px + 2px) * 2 - 1px)'],
  ['left', 'calc(10px * -2)'], ['top', 'calc(3px * 1.5)'], ['letter-spacing', 'calc(1px * -1)'], ['text-indent', 'calc(4px * -3)'], ['outline-offset', 'calc(2px * -1)'],
  ['padding-left', 'calc(8px * -1)'], ['padding-top', 'calc(4px * 2)'], ['row-gap', 'calc(4px * -1)'], ['column-gap', 'calc(4px * 3)'], ['border-left-width', 'calc(2px * -1)'],
  ['outline-width', 'calc(2px * -1)'], ['min-width', 'calc(10px * -1)'], ['width', 'calc(10px * -1)'], ['scroll-padding-top', 'calc(4px * -1)'], ['scroll-margin-top', 'calc(4px * -1)'],
];

test('calc() of px and numbers computes to the folded px value', async ({page}) => {
  await page.setContent(`<!doctype html><html lang="en"><head><style>body{margin:0}.x{display:flex;position:relative;border-left:0 solid;outline:0 solid}
    ${cases.map(([p, v], i) => `.c${i}{${p}:${v}}`).join('\n')}</style></head><body>${cases.map((_, i) => `<div class="x c${i}"></div>`).join('')}</body></html>`);
  const computed = await page.evaluate(list => list.map(([p], i) => getComputedStyle(document.querySelector(`.c${i}`)).getPropertyValue(p)), cases);
  cases.forEach(([p, v], i) => {
    const folded = foldPxCalc(p, v);
    expect(folded, `${p}: ${v} folds`).toMatch(/^-?\d+(?:\.\d+)?px$/);
    expect(computed[i], `${p}: ${v}`).toBe(folded);
  });
});

test('calc() the fold leaves alone stays unfolded', async () => {
  for (const v of ['calc(10px / 3)', 'calc(100% - 8px)', 'calc(8px + 2)']) expect(foldPxCalc('margin-left', v)).toBe(v);
});
