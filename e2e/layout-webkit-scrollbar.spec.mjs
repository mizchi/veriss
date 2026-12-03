// ::-webkit-scrollbar sizes the scrollbar only: Chromium and WebKit draw a custom one as thick as the bare
// pseudo-element's width / height (0 with display: none), taking space even where scrollbars overlay; Firefox ignores
// it, as Chromium and WebKit do beside scrollbar-width; the parts (-thumb, -track, …) change no thickness. The verifier
// checks a scroll container with the profile's thickness and the custom one
// (packages/veriss/test/webkit-scrollbar.test.mjs): each browser's measured thickness must be one of them.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const html = '<main class="page"><div class="a"><div class="c"></div></div></main>';
const base = `*{box-sizing:border-box;margin:0}html,body,.page{${g}}.a{${g};height:100px;overflow-y:scroll;overflow-x:hidden}.c{height:300px}`;
const cases = [
  ['.a::-webkit-scrollbar{width:10px}', {custom: 10}],
  ['.a::-webkit-scrollbar{width:4px;height:4px}', {custom: 4}],
  ['.a::-webkit-scrollbar{display:none}', {custom: 0}],
  ['.a::-webkit-scrollbar{width:0}', {custom: 0}],
  ['.a::-webkit-scrollbar-thumb{background:red}.a::-webkit-scrollbar-track{background:#eee}', {}],
  ['.a{scrollbar-width:none}.a::-webkit-scrollbar{width:10px}', {none: true}],
];
const measure = page => page.evaluate(() => { const a = document.querySelector('.a'); return a.offsetWidth - a.clientWidth; });

test('the scroll container\'s scrollbar thickness in the browser is one the verifier checks', async ({page, browserName}) => {
  // Chromium with its classic scrollbars (Playwright hides them by default), so the native bar has a width too.
  let browser = null, p = page;
  if (browserName === 'chromium') { const {chromium} = await import('playwright'); browser = await chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars']}); p = await browser.newPage(); }
  try {
    await p.setViewportSize({width: 400, height: 600});
    await p.setContent(`<!doctype html><style>${base}</style>${html}`);
    const native = await measure(p);
    for (const [css, expected] of cases) {
      await p.setContent(`<!doctype html><style>${base}${css}</style>${html}`);
      const measured = await measure(p);
      const drawsCustom = browserName !== 'firefox';
      expect(measured, css).toBe(expected.none ? 0 : drawsCustom && expected.custom !== undefined ? expected.custom : native);
      const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: base + css, viewport: {min: 400, max: 400, height: {min: 600, max: 600}},
        scrollbars: [{name: 'this', inlineSize: native, blockSize: native}], boxes: {'.a': {overflowBlock: 'scroll'}}});
      expect(report.diagnostics.filter(d => d.severity === 'unknown'), css).toEqual([]);
      const checked = [...new Set(report.scrollbars.filter(s => s.box === '.a').map(s => s.inlineSize))];
      expect(checked, css).toContain(measured);
    }
  } finally { await browser?.close(); }
});

test('the page scrollbar: Chromium draws it from html\'s or body\'s ::-webkit-scrollbar; the verifier checks that width too', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'the viewport custom scrollbar is a Chromium behaviour (WebKit and Firefox keep the native one: the profile width)');
  const {chromium} = await import('playwright');
  const browser = await chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars']});
  try {
    const p = await browser.newPage();
    await p.setViewportSize({width: 400, height: 600});
    const doc = '<main class="page"><div class="tall"></div></main>';
    const css = extra => `*{box-sizing:border-box;margin:0}html,body,.page{${g}}html{overflow-y:auto}.tall{height:2000px}${extra}`;
    for (const extra of ['html::-webkit-scrollbar{width:6px;height:6px}', 'body::-webkit-scrollbar{width:6px;height:6px}', '::-webkit-scrollbar{width:6px;height:6px}']) {
      await p.setContent(`<!doctype html><style>${css(extra)}</style>${doc}`);
      expect(await p.evaluate(() => innerWidth - document.documentElement.clientWidth), extra).toBe(6);
      const report = analyzeHTML(`<html lang="en"><body>${doc}</body></html>`, {name: 'P', css: css(extra), viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, scrollbars: [{name: 'classic', inlineSize: 15, blockSize: 15}]});
      expect([...new Set(report.scrollbars.filter(s => s.viewport).map(s => s.inlineSize))], extra).toContain(6);
    }
  } finally { await browser.close(); }
});
