// html { overflow-y: auto } with a classic scrollbar: the page scrollbar shows only where the page is taller than the
// viewport, and where it shows, html, body and their children are laid out in the narrowed width (nothing sticks out
// of its parent). The verifier narrows the page exactly there: body's width and the absence of E_LAYOUT_PROTRUSION
// agree with the browser, and a 100vw box is warned about (W_LAYOUT_VW_SCROLLBAR) exactly where the page scrolls
// sideways.
//
// Classic scrollbars: Chromium without --hide-scrollbars and with the overlay-scrollbar features off draws 15px ones;
// WebKit draws a styled ::-webkit-scrollbar as a classic one of that width (added to the browser's page only). Headless
// Firefox draws overlay scrollbars whatever ui.useOverlayScrollbars says (they take no width; only a headed Firefox
// takes the pref), so it is skipped.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const launch = (playwright, browserName) => browserName === 'chromium'
  ? playwright.chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar,OverlayScrollbars,FluentOverlayScrollbar']})
  : playwright.webkit.launch();
const styledBar = browserName => browserName === 'webkit' ? '::-webkit-scrollbar{width:15px;height:15px;background:#ddd}::-webkit-scrollbar-thumb{background:#888}' : '';
const html = '<html lang="en"><body><main class="m"><div class="c"></div></main></body></html>';
const width = 480;
// [extra css, viewport height]
const cases = [
  ['.c{height:100px}', 700], ['.c{height:3000px}', 700],
  ['html,body{height:100%}.c{height:100px}', 700], ['html,body{height:100%}.c{height:3000px}', 700],
  ['.c{height:700px}', 650], ['.c{height:700px}', 750],
  ['.m{display:grid;grid-template-columns:minmax(0,1fr)}.c{height:100px;width:100vw}', 700], ['.m{display:grid;grid-template-columns:minmax(0,1fr)}.c{height:3000px;width:100vw}', 700],
];

test('html { overflow-y: auto }: the page scrollbar narrows the page exactly where it shows, and nothing sticks out', async ({playwright, browserName}) => {
  test.skip(browserName === 'firefox', 'headless Firefox draws overlay scrollbars only (no width to narrow the page)');
  const browser = await launch(playwright, browserName);
  // (A fresh page per case: WebKit keeps a page's styled scrollbar hidden after its content and size change.)
  const probe = await browser.newPage({viewport: {width, height: 700}});
  await probe.setContent(`<!doctype html><html><head><style>${styledBar(browserName)}</style></head><body style="margin:0"><div style="height:3000px"></div></body></html>`);
  const scrollbar = await probe.evaluate(() => innerWidth - document.documentElement.clientWidth);
  await probe.close();
  expect(scrollbar, 'a classic scrollbar takes width').toBeGreaterThan(0);
  const scrollbars = [{name: 'classic', inlineSize: scrollbar, blockSize: scrollbar}];
  for (const [extra, height] of cases) {
    const css = `*{box-sizing:border-box;margin:0}html{overflow-y:auto}${extra}`;
    const page = await browser.newPage({viewport: {width, height}});
    await page.setContent(`<!doctype html>${html.replace('<body>', `<head><style>${css}${styledBar(browserName)}</style></head><body>`)}`);
    const b = await page.evaluate(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const chain = [document.documentElement, document.body, document.querySelector('.m'), document.querySelector('.c')].map(e => e.getBoundingClientRect());
      return {scrolls: document.documentElement.scrollHeight > innerHeight, body: rect('body').width, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        sticksOut: chain.slice(1).some((r, i) => r.left < chain[i].left || r.right > chain[i].right)};
    });
    await page.close();
    const r = analyzeHTML(html, {name: 'P', css, viewport: {min: width, max: width, height: {min: height, max: height}}, scrollbars, integrity: true});
    const label = `${extra} at ${width}×${height} (scrollbar ${scrollbar}px, browser scrolls ${b.scrolls})`;
    const protrusions = r.diagnostics.filter(d => d.code === 'E_LAYOUT_PROTRUSION').map(d => d.box);
    expect(protrusions.length > 0, `${label}: protrusions ${protrusions}`).toBe(b.sticksOut);
    expect(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), label).toEqual([]);
    // body's width in the report (viewport width + constant) is the browser's.
    const bodyWidths = new Set(r.sizes.filter(row => row.box.startsWith('body')).map(row => Number(row.inlineSize.coefficient) * width + Number(row.inlineSize.constant)));
    expect([...bodyWidths], label).toEqual([b.body]);
    const warned = (r.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_VW_SCROLLBAR');
    expect(warned, `${label}: sideways ${b.sideways}`).toBe(b.sideways);
    expect(r.status, `${label}: ${r.diagnostics.map(d => d.message).join(' | ')}`).toBe(b.sideways ? 'violated' : 'verified');
  }
  await browser.close();
});
