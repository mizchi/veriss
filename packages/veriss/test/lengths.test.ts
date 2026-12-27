// lengths.ts: px, rem against the analysed root, and env(safe-area-inset-*) against the declared safe area.
import {afterEach, expect, test} from 'vite-plus/test';
import {div, q} from '../src/layout/linear.ts';
import type {Rational} from '../src/layout/linear.ts';
import {scalar} from '../src/layout/region.ts';
import {isSpacing, leadingInset, isViewportSpacing, linearLength, positiveSpacing, px, pxSyntax, rootFontSize, safeArea, setRootFontSize, setSafeArea, spacing, spacingSyntax, writtenLength} from '../src/layout/lengths.ts';

afterEach(() => { setRootFontSize(null); setSafeArea(null); });
const unsupported = 'Unsupported CSS pixel length';

test('px and zero, exactly', () => {
  expect(px('12.25px')).toEqual(q('12.25'));
  expect(px('0')).toEqual(q(0));
  expect(px(`1.${'1'.repeat(20)}px`)).toEqual(q(`1.${'1'.repeat(20)}`));
  for (const text of [`1.${'1'.repeat(21)}px`, '5', '-5px', '1.px', '.5px', '5pxx', 'x5px', '00', '1em', 'auto', '', '10%', '5 px']) expect(() => px(text), text).toThrow(`${unsupported}: ${text}`);
  expect(() => px(undefined as unknown as string)).toThrow(unsupported);
});

test('rem needs the root font size', () => {
  expect(() => px('2rem')).toThrow(`${unsupported}: 2rem`);
  setRootFontSize(q(10));
  expect(rootFontSize).toEqual(q(10));
  expect(px('2rem')).toEqual(q(20));
  expect(px('11.25rem')).toEqual(q('112.5'));
  for (const text of ['-1rem', '1remx', 'x1rem', '1.rem', `1.${'1'.repeat(21)}rem`]) expect(() => px(text), text).toThrow(unsupported);
});

test('the safe area: 0 unless declared, and unknown under viewport-fit=cover', () => {
  const texts = ['env(safe-area-inset-top)', 'env( safe-area-inset-top , 12.25px )', 'env(safe-area-inset-top,0)', 'env(safe-area-inset-top,2px)', 'env(safe-area-inset-top, 12px  )'];
  for (const text of texts) expect(px(text), text).toEqual(q(0));
  setSafeArea({top: 44, bottom: '34.5'});
  expect(safeArea).toEqual({top: 44, bottom: '34.5'});
  for (const text of texts) expect(px(text), text).toEqual(q(44));
  expect(['bottom', 'left', 'right'].map(side => px(`env(safe-area-inset-${side})`))).toEqual([q('34.5'), q(0), q(0)]);
  expect(px('max(20px, env(safe-area-inset-top))')).toEqual(q(44));
  expect(px('max( 50.25px , env(safe-area-inset-top) )')).toEqual(q('50.25'));
  expect(px('max(0px,env(safe-area-inset-top))')).toEqual(q(44));
  for (const text of ['env(safe-area-inset-top)x', 'xenv(safe-area-inset-top)', 'env(safe-area-inset-top, 1em)', 'env(titlebar-area-x)', 'max(1px, 2px)', 'max(0, env(safe-area-inset-top))', 'max(1px, env(safe-area-inset-top))x', 'xmax(1px, env(safe-area-inset-top))']) expect(() => px(text), text).toThrow(unsupported);
  setSafeArea('unknown');
  expect(() => px('env(safe-area-inset-top)')).toThrow("env(safe-area-inset-top): viewport-fit=cover lets the page under the device's safe area; declare the safeArea option");
});

test('pxSyntax accepts what resolves later, whatever is known now', () => {
  setSafeArea('unknown');
  for (const text of ['1px', '0', '11.25rem', '11.25em', '2em', 'env(safe-area-inset-top)', 'max(1px, env(safe-area-inset-top))']) expect(() => pxSyntax(text), text).not.toThrow();
  for (const text of ['auto', '5', '-1em', 'x1em', '1emx', '1.em', '1vw', `1.${'1'.repeat(21)}em`]) expect(() => pxSyntax(text), text).toThrow(`${unsupported}: ${text}`);
});

test('viewport spacing: a math function or a viewport unit, with nothing that needs more than the viewport', () => {
  for (const text of ['5vw', '+5vw', '-5vw', '.5vh', '.25vh', '1.25vmin', '10vmax', '5svw', '5lvh', '5dvh', 'calc(5vw + 4px)', 'min(1px, 2vw)', 'max(1px, 2vw)', 'clamp(1px, 2vw, 3px)', 'calc(1px + env(safe-area-inset-bottom))', 'max(env( safe-area-inset-top ), env(safe-area-inset-left, 12.5px))']) expect(isViewportSpacing(text), text).toBe(true);
  for (const text of ['5px', '0', '5%', 'vw', '5vwx', 'x5vw', '5.vw', 'auto', 'normal', 'xcalc(5vw)', 'max(1px, 5%)', 'env(safe-area-inset-top)', 'calc(1px + env(titlebar-area-height))', 'calc(1px + env(safe-area-inset-top, 5%))', 'calc(env(safe-area-inset-top) + env(keyboard-inset-top))', 'max(1px, var(--a))']) expect(isViewportSpacing(text), text).toBe(false);
  expect(() => spacingSyntax('max(24px, 5vw)')).not.toThrow();
  expect(() => spacingSyntax('24px')).not.toThrow();
  expect(() => spacingSyntax('calc(-5vw)')).not.toThrow();
  expect(() => spacingSyntax('-5vw')).toThrow('Unsupported CSS pixel length: -5vw');
  expect(() => spacingSyntax('5%')).toThrow('Unsupported CSS pixel length: 5%');
});

test('a linear length is read back exactly as spacing, and by nothing that needs a px constant', () => {
  const value = {x: q('0.55'), y: div(q(-10), q(33)), b: div(q(-900), q(11))}, text = linearLength(value);
  expect(spacing(text)).toEqual(value);
  expect(spacing('12.5px')).toEqual(scalar(q('12.5')));
  expect(() => spacing('5vw')).toThrow('Unsupported CSS pixel length: 5vw');
  expect(() => px(text)).toThrow('A padding or gap that varies with the viewport is not modeled here');
  for (const near of [`x${text}`, `${text}x`]) expect(() => spacing(near)).toThrow('Unsupported CSS pixel length');
  expect(['0', '12px', '12.5px', '12.25px', text].map(isSpacing)).toEqual(Array(5).fill(true));
  expect(['ua', '5vw', '-1px', '12pxx', 'x12px', '00', '1.px', undefined as unknown as string].map(isSpacing)).toEqual(Array(8).fill(false));
  expect(['0', '0px', '0.5px', text].map(positiveSpacing)).toEqual([false, false, true, true]);
});

test('writtenLength: a linear length as CSS, any other value as it is', () => {
  const written = (x: Rational, y: Rational, b: Rational) => writtenLength(linearLength({x, y, b})), zero = q(0);
  expect(written(q('0.05'), zero, zero)).toBe('5vw');
  expect(written(zero, q('0.1'), zero)).toBe('10vh');
  expect(written(q('0.05'), q('0.1'), q(-4))).toBe('calc(5vw + 10vh + -4px)');
  expect(written(div(q(1), q(3)), zero, zero)).toBe('calc(100/3 * 1vw)');
  expect(['24px', 'auto', 'clamp(1px, 2vw, 3px)'].map(writtenLength)).toEqual(['24px', 'auto', 'clamp(1px, 2vw, 3px)']);
});

test('leadingInset: the safe-area inset a text starts with', () => {
  expect(leadingInset('env(safe-area-inset-top, 4px) + env(safe-area-inset-left)')).toBe('env(safe-area-inset-top, 4px)');
  for (const text of ['1px + env(safe-area-inset-top)', 'env(titlebar-area-height)', '']) expect(leadingInset(text), text).toBe(undefined);
});
