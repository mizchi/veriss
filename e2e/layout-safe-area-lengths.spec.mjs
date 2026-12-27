// env(safe-area-inset-*) inside calc() / min() / max() / clamp(), in paddings, gaps and sizes, against the browser: with
// Chromium's safe-area override, and with the insets of 0 that every desktop browser reports.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const lengths = ['calc(64px + 32px + env(safe-area-inset-bottom))', 'calc(10px + env(safe-area-inset-bottom, 5px))', 'max(16px, calc(env(safe-area-inset-bottom) - 10px))', 'clamp(8px, env(safe-area-inset-left), 30px)',
  'calc(2vw + env(safe-area-inset-bottom))', 'min(5vw, calc(4px + env(safe-area-inset-top)))', 'calc(env(safe-area-inset-top) + env(safe-area-inset-bottom))', 'calc(1rem + 2 * env(safe-area-inset-right))', 'calc(20px - env(safe-area-inset-bottom))'];
const places = ['.o{padding-bottom:$}', '.o{padding:0 $}', '.o{display:grid;grid-template-columns:1fr 1fr;gap:$}', '.o{display:flex;flex-direction:column;gap:$}', '.o{height:$}', '.o{min-height:$}', '.a{width:$}', '.a{max-width:$}', '.o{padding-left:4px;width:calc(100% - $)}'];
const areas = [{top: 0, right: 0, bottom: 0, left: 0}, {top: 47, right: 0, bottom: 34, left: 0}, {top: 0, right: 44, bottom: 21, left: 44}];
test('lengths that read the safe area are laid out as in the browser', async ({page, browserName}) => {
  test.setTimeout(120_000);
  const client = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  let compared = 0;
  for (const safeArea of client ? areas : areas.slice(0, 1)) for (const place of places) for (const length of lengths) {
    const css = `*{box-sizing:border-box;margin:0}html{font-size:16px}.a,.b{height:20px}${place.replace('$', length)}`;
    const html = `<html lang="en"><head><meta name="viewport" content="width=device-width, viewport-fit=cover"><style>${css}</style></head><body><div class="o"><div class="a"></div><div class="b"></div></div></body></html>`;
    const report = analyzeHTML(html.replace(/<style>.*<\/style>/, ''), {name: 'P', css, block: true, safeArea, viewport: {min: 320, max: 1000, height: {min: 700, max: 700}}});
    if (client) await client.send('Emulation.setSafeAreaInsetsOverride', {insets: safeArea});
    await page.setContent(`<!doctype html>${html}`);
    for (const width of [320, 700, 1000]) {
      await page.setViewportSize({width, height: 700});
      const boxes = await page.evaluate(() => ['o', 'a', 'b'].map(name => { const r = document.querySelector(`.${name}`).getBoundingClientRect(); return [name, [r.x, r.y, r.width, r.height]]; }));
      for (const [name, rect] of boxes) {
        const at = `${place} / ${length} / ${JSON.stringify(safeArea)} at ${width}px: .${name}`;
        const holds = ({min, max, minInclusive, maxInclusive}) => (min < width || (min === width && minInclusive !== false)) && (width < max || (width === max && maxInclusive !== false));
        expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), at).toEqual([]);
        const row = report.sizes.find(s => s.box.endsWith(`.${name}`) && holds(s.range));
        const mine = [row.rect.inlineStart, row.rect.blockStart, row.inlineSize, row.blockSize].map(e => n(e.coefficient) * width + n(e.constant) + n(e.heightCoefficient) * 700);
        expect(Math.max(...mine.map((v, i) => Math.abs(v - rect[i]))), `${at} is ${rect}, not ${mine}`).toBeLessThan(0.07);
        compared++;
      }
    }
  }
  expect(compared).toBe((client ? 3 : 1) * places.length * lengths.length * 9);
});
