// #60: the analysis proves layout for a mouse (hover: hover, pointer: fine) and runs the paint checks again for a touch
// screen (hover: none, pointer: coarse; packages/veriss/src/layout/conditions.mjs touchInput). Each browser's desktop
// context is the first; a mobile context with touch (Chromium and WebKit: Firefox has no mobile emulation) is the second.
import {test, expect} from '@playwright/test';

const queries = ['(hover: hover)', '(hover: none)', '(any-hover: hover)', '(any-hover: none)', '(pointer: fine)', '(pointer: coarse)', '(any-pointer: fine)', '(any-pointer: coarse)'];
const matching = page => page.evaluate(list => list.filter(q => matchMedia(q).matches), queries);

test('a desktop context is a mouse: hover: hover, pointer: fine', async ({page}) => {
  await page.setContent('<!doctype html><html lang="en"><body></body></html>');
  expect(await matching(page)).toEqual(['(hover: hover)', '(any-hover: hover)', '(pointer: fine)', '(any-pointer: fine)']);
});

test('a mobile context with touch is a touch screen: hover: none, pointer: coarse', async ({browser, browserName}) => {
  test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)');
  const context = await browser.newContext({isMobile: true, hasTouch: true, viewport: {width: 390, height: 844}});
  const page = await context.newPage();
  await page.setContent('<!doctype html><html lang="en"><body></body></html>');
  expect(await matching(page)).toEqual(['(hover: none)', '(any-hover: none)', '(pointer: coarse)', '(any-pointer: coarse)']);
  await context.close();
});
