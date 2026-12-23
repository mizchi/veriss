import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const base = 'html,body{margin:0;display:grid;grid-template-columns:minmax(0,1fr)}main{display:grid;grid-template-columns:minmax(0,1fr)}.w{display:grid;grid-template-columns:24px minmax(0,1fr);gap:8px;min-height:44px}.t{display:block;height:24px}';
const full = {display: 'block', 'box-sizing': 'border-box', appearance: 'none', width: '24px', height: '24px', 'min-width': '24px', 'min-height': '24px', margin: '0', padding: '0', border: '2px solid #333'};
const analyze = (type, declarations) => analyzeHTML(`<html lang="en"><body><main><div class="w"><input class="c" type="${type}" aria-label="Weekly"><div class="t"></div></div></main></body></html>`, {
  name: 'P', css: `${base}.c{${Object.entries(declarations).map(([k, v]) => `${k}:${v}`).join(';')}}`, viewport: {min: 320, max: 1280, height: {min: 300, max: 900}},
});
const without = (...keys) => Object.fromEntries(Object.entries(full).filter(([k]) => !keys.includes(k)));
const oneSide = {...without('padding'), 'padding-top': '0', 'padding-right': '0', 'padding-bottom': '0'};
const unknownReason = r => r.diagnostics.filter(d => d.code.startsWith('U_')).map(d => d.message).join('\n');

test('a checkbox or radio whose box values are left to the browser is Unknown, naming the properties to set', () => {
  for (const type of ['checkbox', 'radio']) {
    assert.equal(analyze(type, full).status, 'verified');
    for (const [declarations, named] of [[oneSide, /padding/], [['min-width'], /min-width/], [['min-height'], /min-height/], [['box-sizing'], /box-sizing/], [['padding'], /padding/], [['border'], /border-width/], [['min-width', 'padding'], /min-width.*padding|padding.*min-width/]].map(([d, n]) => [Array.isArray(d) ? without(...d) : d, n])) {
      const r = analyze(type, declarations);
      assert.equal(r.status, 'unknown', `${type} ${JSON.stringify(declarations)}`);
      const reason = unknownReason(r);
      assert.match(reason, /^\.c: /m, reason);
      assert.match(reason, named, reason);
      assert.doesNotMatch(reason, /Unsupported CSS (?:pixel )?length: ua|Unsupported box-sizing/, reason);
    }
  }
});
