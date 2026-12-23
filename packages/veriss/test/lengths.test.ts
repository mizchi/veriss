// lengths.ts: px, rem against the analysed root, and env(safe-area-inset-*) against the declared safe area.
import {afterEach, expect, test} from 'vite-plus/test';
import {q} from '../src/layout/linear.ts';
import {px, pxSyntax, rootFontSize, safeArea, setRootFontSize, setSafeArea} from '../src/layout/lengths.ts';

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
