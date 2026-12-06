// Chromium's measurement of one case: hover the target and record which elements' layout rectangles moved (transforms
// switched off while reading them: a transform is not a layout shift) and the layout-shift entries (Layout Instability
// API) without recent input. `page` is a Playwright page of Chromium; other engines have no layout-shift entries.
// The analysis models standards mode: a case without a doctype would be drawn in quirks mode.
const withoutDoctype = html => html.replace(/^\s*<!doctype[^>]*>/i, '');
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
  // (A probe for whether the target still has :hover at the end: Chromium's el.matches(':hover') answers false while the
  // :hover rules apply, measured. A custom property lays out nothing; the prediction is made without it.) The stylesheet
  // is added to the parsed document, whatever the markup's case or shape.
  const css = `${c.css}:is(${c.target}):hover{--shift-eval-held:1}`;
  await page.route('http://shift-eval.test/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>${withoutDoctype(c.html)}` }), { times: 1 });
  await page.goto('http://shift-eval.test/');
  await page.addStyleTag({ content: css });
  await settle(page);
  // Rest the pointer on a corner outside the target, so the layout before is the unhovered one.
  const start = await page.locator(c.target).first().boundingBox();
  const rest = [[c.width - 1, c.height - 1], [0, 0], [c.width - 1, 0], [0, c.height - 1]]
    .find(([x, y]) => !start || x < start.x || x >= start.x + start.width || y < start.y || y >= start.y + start.height);
  if (!rest) throw new Error(`${c.target} covers every corner of the viewport: no unhovered place for the pointer`);
  await page.mouse.move(...rest);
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
  const box = await page.locator(c.target).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  // Transitions (a delayed one included) run to their end before the layout after is read; entries are delivered after
  // the frame.
  await page.waitForFunction(() => document.getAnimations().every(a => !(a instanceof CSSTransition) || a.playState === 'finished'), null, { timeout: 10_000 });
  await settle(page);
  await page.waitForTimeout(100);
  const entries = await page.evaluate(() => window.__shifts);
  // Held: the target keeps :hover over 20 frames. A box that moves from under the pointer loses it, moves back, gets it
  // again: one reading lands on either phase of that.
  const held = await page.locator(c.target).first().evaluate(el => new Promise(done => {
    let frames = 20, ok = true;
    const tick = () => { ok &&= getComputedStyle(el).getPropertyValue('--shift-eval-held').trim() === '1'; if (--frames > 0) requestAnimationFrame(tick); else done(ok); };
    requestAnimationFrame(tick);
  }));
  const after = await page.evaluate(rects);
  const moved = Object.keys(before).filter(path => after[path] && (Math.abs(after[path][0] - before[path][0]) > 0.01 || Math.abs(after[path][1] - before[path][1]) > 0.01));
  return { targetPath, held, moved, score: entries.filter(e => !e.hadRecentInput).reduce((a, e) => a + e.value, 0), entries: entries.length };
}

// Chromium's measurement of an animation case: the layout-shift entries from page load for as long as the animation
// runs, after its delay (an infinite one: 6.5 s, more than one 5 s session window), and Chromium's CLS of them, the largest session
// window (entries less than 1 s apart, the window at most 5 s long). The moved boxes are the entries' sources, which list
// at most five nodes per entry: enough to catch a box moving that was not predicted, not to prove one did not move.
const observe = `<script>window.__shifts=[];new PerformanceObserver(l=>{for(const e of l.getEntries()){const path=n=>{const p=[];for(let el=n;el&&el!==document.documentElement;el=el.parentElement){if(!el.parentElement)return null;p.unshift([...el.parentElement.children].filter(c=>c.tagName!=='HEAD').indexOf(el));}return['P',...p].join('/');};window.__shifts.push({t:e.startTime,value:e.value,input:e.hadRecentInput,sources:(e.sources||[]).map(s=>s.node&&s.node.nodeType===1?path(s.node):null).filter(Boolean)});}}).observe({type:'layout-shift',buffered:true});</script>`;

export function largestSessionWindow(entries) {
  let best = 0, sum = 0, first = -Infinity, last = -Infinity;
  for (const { t, value } of entries) {
    if (t - last >= 1000 || t - first >= 5000) { sum = 0; first = t; }
    sum += value; last = t; best = Math.max(best, sum);
  }
  return best;
}

export async function measureAnimation(page, c) {
  await page.setViewportSize({ width: c.width, height: c.height });
  await page.mouse.move(c.width - 1, c.height - 1);
  // In front of the markup, the parser puts both into the (implied) head, whatever the markup's case or shape; the
  // stylesheet applies from the first layout, so adding it is not a shift of its own.
  const body = `<!doctype html>${observe}<style>${c.css}</style>${withoutDoctype(c.html)}`;
  await page.route('http://shift-eval.test/', route => route.fulfill({ contentType: 'text/html', body }), { times: 1 });
  await page.goto('http://shift-eval.test/');
  const runs = Math.max(0, c.delay) + (c.count === 'infinite' ? 6.5 : c.duration * Number(c.count) + 0.6);
  await page.waitForTimeout(Math.ceil(runs * 1000));
  const shifts = (await page.evaluate(() => window.__shifts)).filter(e => !e.input);
  const targetPath = await page.evaluate(selector => {
    let el = document.querySelector(selector), parts = [];
    for (; el !== document.documentElement; el = el.parentElement) parts.unshift([...el.parentElement.children].filter(c => c.tagName !== 'HEAD').indexOf(el));
    return ['P', ...parts].join('/');
  }, c.target);
  return { targetPath, moved: [...new Set(shifts.flatMap(e => e.sources))].sort(), score: largestSessionWindow(shifts), entries: shifts.length, partialMoved: true };
}
