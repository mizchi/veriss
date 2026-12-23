import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// The html element with an auto height (in block flow) is as tall as its content, so a percentage height, min-height or
// max-height on body refers to an indefinite height and computes to auto (0, none) as for any block-flow child of an
// auto-height parent (CSS 2.2 §10.5, checklist F56 and I45). Measured in Chromium, Firefox and WebKit in standards mode
// with a 20px child in a 300×250 viewport: body{height:100%}, body{min-height:100%}, body{height:100%;max-height:10%},
// and html{min-height:100%} body{height:100%} all leave body 20px tall. (Without a doctype the browsers are in quirks
// mode, where body fills the viewport: checkDoctype reports that.)
const run = css => analyzeHTML('<!doctype html><html lang="en"><body><div class="w"><div class="k"></div></div></body></html>', {name: 'P', css: `html,body,.w,.k{display:block}html,body{margin:0}.k{height:20px}${css}`, viewport: {min: 300, max: 300, height: {min: 250, max: 250}}});
const n = t => { const [a, b = '1'] = String(t ?? '0').split('/'); return Number(a) / Number(b); };
const height = (r, label) => { const v = r.sizes.find(s => s.box === label && s.rect).rect.blockSize; return n(v.constant) + 300 * n(v.coefficient) + 250 * n(v.heightCoefficient); };

for (const css of ['body{height:100%}', 'body{min-height:100%}', 'body{height:100%;max-height:10%}', 'body{height:100%}.w{height:100%}', 'html{min-height:100%}body{height:100%}'])
  test(`a percentage height on body under an auto-height html is auto: ${css}`, () => {
    const r = run(css);
    assert.deepEqual(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), []);
    assert.equal(height(r, 'body@P/0'), 20);
    assert.equal(height(r, '.w'), 20);
  });

test('html with a percentage height of the viewport still makes body\'s percentage definite', () => {
  const r = run('html,body{height:100%}');
  assert.equal(height(r, 'body@P/0'), 250);
});
