// positioned.ts: insets as affine functions of the containing block, and the origin they give, worked out by hand.
import {expect, test} from 'vite-plus/test';
import {q} from '../src/layout/linear.ts';
import {scalar, width} from '../src/layout/region.ts';
import {absoluteMarginText, absoluteOrigin, insetLength} from '../src/layout/positioned.ts';

/** x·W + b. */
const e = (x: number | string, b: number | string) => ({x: q(x), y: q(0), b: q(b)});
/** The containing block: W - 20 wide, 300 high. */
const basis = e(1, -20);

test('an inset: px, a percentage of the basis, or a sum of them', () => {
  const values: [string, ReturnType<typeof e>][] = [
    ['0', e(0, 0)], ['12px', e(0, 12)], ['-12.25px', e(0, '-12.25')], ['+12px', e(0, 12)], ['50%', e('0.5', -10)], ['-12.5%', e('-0.125', '2.5')], ['+50%', e('0.5', -10)],
    ['calc(50% + 5px)', e('0.5', -5)], ['calc(5px - 50%)', e('-0.5', 15)], ['calc( 50%  -  -5px )', e('0.5', -5)], ['calc(1px + 2px - 4px + 50%)', e('0.5', -11)], ['calc(7px)', e(0, 7)],
    ['env(safe-area-inset-top)', e(0, 0)], ['env( safe-area-inset-left , 5px )', e(0, 0)], ['env(safe-area-inset-right,0)', e(0, 0)], ['env(safe-area-inset-bottom  , 5px)', e(0, 0)], ['calc(env(safe-area-inset-top) + 5px)', e(0, 5)],
    [`calc(${Array(16).fill('1px').join(' + ')})`, e(0, 16)], [`1.${'1'.repeat(20)}px`, e(0, `1.${'1'.repeat(20)}`)],
  ];
  for (const [text, value] of values) expect(insetLength(text, basis), text).toEqual(value);
  for (const text of ['auto', '5', '5em', '-0', '+0', '.5px', '1.px', '5pxx', 'x5px', '+-5px', `1.${'1'.repeat(21)}px`, 'xenv(safe-area-inset-top)', 'env(safe-area-inset-top)x', 'env(safe-area-inset-top, f(1))']) expect(() => insetLength(text, basis), text).toThrow(`Unsupported positioned length: ${text}`);
  // Inside calc() a zero needs its unit; products and nested functions are not read.
  for (const text of ['calc(0)', 'calc(0 + 5px)', 'calc(5px - 0)', 'calc(5px * 2)', 'calc(calc(1px))', 'calc(1px+2px)', 'calc(1px +2px)']) expect(() => insetLength(text, basis), text).toThrow('Unsupported positioned length');
  for (const text of ['calc()', 'calc(1px', 'calc(1px)x', 'calc(1px)calc(2px)', 'calc(((1px)))', `calc(${Array(17).fill('1px').join(' + ')})`]) expect(() => insetLength(text, basis), text).toThrow(`Unsupported positioned calc: ${text}`);
});

test('a margin of an absolute box is 0 or px', () => {
  for (const text of [undefined, '0', '0px', '12px', '-12.25px', `1.${'1'.repeat(20)}px`]) expect(absoluteMarginText(text), text).toBe(true);
  for (const text of ['auto', '5%', '5', '00', '-0', '+5px', '1.px', '5pxx', 'x5px', '', `1.${'1'.repeat(21)}px`]) expect(absoluteMarginText(text), text).toBe(false);
});

test('the origin: from the start inset, or back from the end one', () => {
  const containing = {inline: basis, block: scalar(300)}, size = {inline: scalar(50), block: scalar(40)};
  const auto = {left: 'auto', right: 'auto', top: 'auto', bottom: 'auto'};
  const origin = (style: Record<string, string>, known?: Parameters<typeof absoluteOrigin>[3]) => absoluteOrigin({...auto, ...style}, containing, size, known);
  expect(origin({left: '10px', top: '10%'})).toEqual({inline: e(0, 10), block: e(0, 30)});
  expect(origin({right: '10px', bottom: '10%'})).toEqual({inline: e(1, -80), block: e(0, 230)});
  expect(origin({left: '10px', top: '5px', 'margin-left': '3px', 'margin-top': '-4px', 'margin-right': '99px', 'margin-bottom': '99px'})).toEqual({inline: e(0, 13), block: e(0, 1)});
  expect(origin({right: '10px', bottom: '5px', 'margin-right': '3px', 'margin-bottom': '-4.5px', 'margin-left': '99px', 'margin-top': '99px'})).toEqual({inline: e(1, -83), block: e(0, '259.5')});
  expect(origin({left: '0', top: '0', 'margin-left': '0', 'margin-top': '0px'})).toEqual({inline: e(0, 0), block: e(0, 0)});
  // The static position, where both insets are auto.
  expect(origin({top: '0'}, {inline: width})).toEqual({inline: width, block: e(0, 0)});
  expect(origin({left: '0'}, {block: scalar(7)})).toEqual({inline: e(0, 0), block: e(0, 7)});
  expect(origin({left: '1px', bottom: '0'}, {inline: width, block: width})).toEqual({inline: e(0, 1), block: e(0, 260)});
  expect(() => origin({top: '0'})).toThrow('Absolute positioning with no inset on the inline axis needs its static position, which is not known here');
  expect(() => origin({left: '0'}, {inline: width})).toThrow('no inset on the block axis');
  expect(() => origin({left: '0', right: '0', top: '0'}, {inline: width})).toThrow('Absolute positioning with both insets on the inline axis (left and right) is not modeled');
  expect(() => origin({left: '0', top: '0', bottom: '0'})).toThrow('both insets on the block axis (top and bottom)');
  expect(() => origin({left: '0', top: '0', 'margin-left': 'auto'})).toThrow('Unsupported margin on an absolutely positioned box: margin-left: auto');
  expect(() => origin({left: '0', bottom: '0', 'margin-bottom': '5%'})).toThrow('margin-bottom: 5%');
});
