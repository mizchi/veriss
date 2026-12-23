import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// accessibility: {document: 'embedded'} — the root is the document of an embedded frame (a widget, a player, an ad
// slot), not a page a user navigates to. The page-level structure rules (page-h1, page-main, region, bypass) ask for a
// page's headings, landmarks and skip links; the page that embeds the frame provides those, so they are not reported
// for it. Everything else (lang, names, alt text, contrast, targets) is judged as for any document.
const html = '<html lang="en"><body><nav class="n"><a class="l" href="/x" aria-label="Home"></a></nav><div class="c"><img class="i" src="/a.png" width="40" height="40"></div></body></html>';
const run = (accessibility, markup = html) => analyzeHTML(markup, {name: 'P', css: '*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.l{display:block;width:60px;height:30px}.c{height:40px}.i{display:block;width:40px;height:40px}', viewport: {min: 320, max: 400, height: {min: 600, max: 800}}, images: {'/a.png': {width: 40, height: 40}}, accessibility});
const codes = r => [...new Set([...(r.diagnostics ?? []), ...(r.accessibility?.warnings ?? [])].map(d => d.code))].sort();
const page = ['W_A11Y_PAGE_H1', 'W_A11Y_NO_MAIN'];

test('a page document gets the page-level structure warnings (control)', () => {
  const c = codes(run(true));
  for (const code of page) assert.ok(c.includes(code), `${code} in ${c}`);
});

test('an embedded document does not get the page-level structure warnings', () => {
  const c = codes(run({document: 'embedded'}));
  for (const code of [...page, 'W_A11Y_REGION', 'W_A11Y_BYPASS']) assert.ok(!c.includes(code), `${code} in ${c}`);
});

test('an embedded document is still judged by the other rules', () => {
  const c = codes(run({document: 'embedded'}));
  assert.ok(c.includes('E_A11Y_IMAGE_ALT'), c.join());
  const noLang = run({document: 'embedded'}, html.replace(' lang="en"', ''));
  assert.ok(codes(noLang).includes('E_A11Y_HTML_LANG'), codes(noLang).join());
});

test('accessibility.document is validated', () => {
  assert.throws(() => run({document: 'frame'}));
  assert.doesNotThrow(() => run({document: 'page'}));
});
