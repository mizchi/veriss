// Where the insets and the px margins of an absolutely positioned box put it (positioned.ts), on generated boxes:
// px, percentages and calc() on either side of each axis, or on both, in a containing block with padding and borders.
import {test, expect} from '@playwright/test';
import {compareRects, random} from './support/generated-rects.mjs';

const pick = random(1), one = list => list[pick(list.length)];
const atom = () => one(['0px', `${pick(40)}px`, `-${pick(30)}px`, `+${pick(20)}.5px`, `${pick(60)}%`, `-${pick(20)}%`, `${pick(30)}.25%`]);
const inset = () => pick(9) ? length() : '0';
const length = () => one([atom, atom, () => `calc(${Array.from({length: 1 + pick(4)}, atom).join(one([' + ', ' - ']))})`, () => `calc( ${atom()}  -  ${atom()} )`])();
const axis = (start, end, size) => {
  const kind = pick(5), out = [];
  if (kind !== 1) out.push(`${start}:${inset()}`);
  if (kind === 1 || kind > 3) out.push(`${end}:${inset()}`);
  if (kind < 4 || pick(2)) out.push(`${size}:${20 + pick(60)}px`);
  if (!pick(3)) out.push(`margin-${start}:${pick(30) - 15}px`);
  if (!pick(3)) out.push(`margin-${end}:${pick(30) - 15}px`);
  return out;
};
const cases = Array.from({length: 400}, () => ({
  css: '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}'
    + `.c{position:relative;height:${100 + pick(100)}px;margin:0 40px;padding:${pick(9)}px ${pick(9)}px;border:${pick(4)}px solid}`
    + `.x{position:absolute;${[...axis('left', 'right', 'width'), ...axis('top', 'bottom', 'height')].join(';')}}`,
  html: '<div class="c"><div class="x"></div></div>',
}));

test('insets and margins of generated absolute boxes', async ({page}, info) => {
  const {pages, boxes, unknown, messages, differing} = await compareRects(page, cases, [320, 501, 800]);
  info.annotations.push({type: 'compared', description: JSON.stringify({pages, boxes, unknown, messages})});
  expect(differing.slice(0, 3), `${differing.length} of ${boxes} boxes differ`).toEqual([]);
  expect(boxes).toBeGreaterThan(1000);
});
