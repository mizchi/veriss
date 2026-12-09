// A fragment given to the HTML adapter is the content of a document's body (packages/veriss/README.md, Fragment input).
// In the browser that body grows with the fragment and the viewport scrolls, so a fragment root taller than the viewport
// is never cut to the viewport's height: the verifier reports the page scroll (pageScroll.overflows), not
// E_LAYOUT_ITEM_SIZE on the root. Checked with the fragment in a body with no margin, in the UA's body (8px margin), and
// as the whole document with the stylesheet's html, body { height: 100% } rule. A root that clips its own content keeps
// the error.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const overlay = [{name: 'overlay', inlineSize: 0, blockSize: 0}];
const cases = [
  // A full-width wrapper around a frame centered in min-height: 100vh (taller than the short viewports).
  {name: 'centered frame', html: '<div class="wrapper"><div class="stage"><div class="frame"></div></div></div>',
    css: '*{box-sizing:border-box}.wrapper{width:100%;position:relative}.stage{min-height:100vh;display:flex;align-items:center;justify-content:center}.frame{width:300px;height:700px;flex-shrink:0;border:12px solid #ccc}', clips: false},
  {name: 'long column', html: '<div class="wrapper"><div class="a"></div><div class="b"></div></div>', css: '.wrapper{display:flex;flex-direction:column;gap:20px}.a,.b{height:400px}', clips: false},
  {name: 'clipping root', html: '<div class="wrapper"><div class="a"></div></div>', css: '.wrapper{height:300px;overflow:hidden}.a{height:900px}', clips: true},
];
const embeddings = {
  'body with no margin': (c) => `<!doctype html><html lang="en"><head><style>body{margin:0}${c.css}</style></head><body>${c.html}</body></html>`,
  'UA body': (c) => `<!doctype html><html lang="en"><head><style>${c.css}</style></head><body>${c.html}</body></html>`,
  'html, body { height: 100% }': (c) => `<!doctype html><html lang="en"><head><style>html,body{margin:0;height:100%}${c.css}</style></head><body>${c.html}</body></html>`,
};

for (const height of [500, 1000]) test(`a fragment root is not cut to the viewport's height (viewport height ${height})`, async ({page}) => {
  await page.setViewportSize({width: 800, height});
  for (const c of cases) {
    const r = analyzeHTML(c.html, {name: 'P', css: `html,body{margin:0;height:100%}${c.css}`, viewport: {min: 800, max: 800, height: {min: height, max: height}}, integrity: true, scrollbars: overlay});
    const errors = r.diagnostics.filter(d => d.severity === 'error').map(d => `${d.code} ${d.box}`);
    for (const [embedding, doc] of Object.entries(embeddings)) {
      await page.setContent(doc(c));
      const b = await page.evaluate(() => {
        const root = document.querySelector('.wrapper'), rect = root.getBoundingClientRect();
        const bottom = Math.max(...[...root.querySelectorAll('*')].map(e => e.getBoundingClientRect().bottom));
        return {rootBottom: rect.bottom, contentBottom: bottom, scrollHeight: document.documentElement.scrollHeight};
      });
      const label = `${c.name} / ${embedding}`;
      // The root holds its content unless it clips it itself, and the page scrolls to the end of it.
      expect(b.contentBottom > b.rootBottom + 0.5, label).toBe(c.clips);
      expect(b.scrollHeight, label).toBeGreaterThanOrEqual(Math.floor(Math.min(b.rootBottom, b.contentBottom)));
      if (embedding === 'body with no margin' && !c.clips) expect(r.pageScroll?.overflows, label).toBe(b.scrollHeight > height);
    }
    // The verifier: errors exactly where the browser cuts content.
    expect(errors.length > 0, `${c.name}: ${errors}`).toBe(c.clips);
  }
});
