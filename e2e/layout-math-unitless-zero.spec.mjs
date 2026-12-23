// Inside a math function a 0 with no unit is a number: beside a length the value is invalid, and the browser drops the
// declaration (or, where env() defers the check, falls back to the initial value). The analysis reads none of them
// (packages/veriss/test/math-unitless-zero.test.ts): a browser that took one as 0px would show here.
import {test, expect} from '@playwright/test';

const invalid = [['left', 'calc(0 + 10px)'], ['left', 'calc(10% - 0)'], ['left', 'calc(0)'], ['width', 'min(0, 50%)'], ['width', 'max(0, 30px)'], ['width', 'clamp(0, 50%, 90px)'], ['max-width', 'min(0, 5px)'], ['flex-basis', 'min(0, 5vw)']];
test('a unitless 0 beside a length is invalid', async ({page}) => {
  await page.setContent('<!doctype html><div id="x"></div>');
  const supports = list => page.evaluate(list => list.map(([property, value]) => CSS.supports(property, value)), list);
  expect(await supports(invalid)).toEqual(invalid.map(() => false));
  // The controls: the same with 0px, and a 0 that is a factor or stands alone.
  const valid = [...invalid.map(([property, value]) => [property, value.replace(/\b0(?=[ ,)])/, '0px')]), ['width', 'calc(10px * 0)'], ['left', '0']];
  expect(await supports(valid)).toEqual(valid.map(() => true));
  // env() is substituted first, then the value is found invalid: the initial value, not the declaration before it.
  const padding = value => page.evaluate(value => { const x = document.querySelector('#x'); x.style.cssText = `padding-left:7px;padding-left:${value}`; return getComputedStyle(x).paddingLeft; }, value);
  expect(await padding('max(0, env(no-such-variable, 12px))')).toBe('0px');
  expect(await padding('max(0px, env(no-such-variable, 12px))')).toBe('12px');
});
