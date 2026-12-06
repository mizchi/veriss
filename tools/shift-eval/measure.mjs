// Chromium's measurement of one case: hover the target and record which elements' layout rectangles moved (transforms
// switched off while reading them: a transform is not a layout shift) and the layout-shift entries (Layout Instability
// API) without recent input. `page` is a Playwright page of Chromium; other engines have no layout-shift entries.
const settle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));

// In the page: every element's layout rectangle by box path, with transforms off.
function rects() {
  const off = document.createElement('style');
  off.textContent = '*,*::before,*::after{transform:none!important;translate:none!important;rotate:none!important;scale:none!important}';
  document.head.append(off);
  const out = {};
  const walk = (el, path) => {
    if (el.getClientRects().length) { const r = el.getBoundingClientRect(); out[path] = [r.left, r.top, r.width, r.height]; }
    [...el.children].filter(c => c.tagName !== 'HEAD' && c !== off).forEach((c, i) => walk(c, `${path}/${i}`));
  };
  walk(document.documentElement, 'P');
  off.remove();
  return out;
}

export async function measureShift(page, c) {
  await page.setViewportSize({ width: c.width, height: c.height });
  await page.mouse.move(c.width - 1, c.height - 1);
  // (A probe for whether the target still has :hover at the end: Chromium's el.matches(':hover') answers false while the
  // :hover rules apply, measured. A custom property lays out nothing; the prediction is made without it.)
  const css = `${c.css}${c.target}:hover{--shift-eval-held:1}`;
  const body = c.html.includes('<head>') ? c.html.replace('<head>', `<head><style>${css}</style>`) : c.html.replace(/<body/, `<head><style>${css}</style></head><body`);
  await page.route('http://shift-eval.test/', route => route.fulfill({ contentType: 'text/html', body }), { times: 1 });
  await page.goto('http://shift-eval.test/');
  await settle(page);
  const targetPath = await page.evaluate(selector => {
    let el = document.querySelector(selector), parts = [];
    if (!el) return null;
    for (; el !== document.documentElement; el = el.parentElement) parts.unshift([...el.parentElement.children].filter(c => c.tagName !== 'HEAD').indexOf(el));
    return ['P', ...parts].join('/');
  }, c.target);
  if (!targetPath) throw new Error(`no element matches ${c.target}`);
  const before = await page.evaluate(rects);
  await page.evaluate(() => {
    window.__shifts = [];
    new PerformanceObserver(list => window.__shifts.push(...list.getEntries().map(e => ({ value: e.value, hadRecentInput: e.hadRecentInput })))).observe({ type: 'layout-shift' });
  });
  const box = await page.locator(c.target).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  await page.waitForTimeout(100); // entries are delivered after the frame
  const entries = await page.evaluate(() => window.__shifts);
  const held = await page.locator(c.target).evaluate(el => getComputedStyle(el).getPropertyValue('--shift-eval-held').trim() === '1');
  const after = await page.evaluate(rects);
  const moved = Object.keys(before).filter(path => after[path] && (Math.abs(after[path][0] - before[path][0]) > 0.01 || Math.abs(after[path][1] - before[path][1]) > 0.01));
  return { targetPath, held, moved, score: entries.filter(e => !e.hadRecentInput).reduce((a, e) => a + e.value, 0), entries: entries.length };
}
