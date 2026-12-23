// Declarative shadow DOM (#48): a <template shadowrootmode> as the child of an element that can host a shadow root
// is that element's shadow root. What renders is the flat tree: the shadow root's children in place of the host's, each
// <slot> (display: contents) holding the host's children assigned to it, or its own content when none is. A <style> in
// the shadow tree styles that tree only, and the document's stylesheet never reaches it; :host and :host(<compound>)
// select the host from inside, and lose to the document's rules on it (and win with !important: Cascade 5 §6.1).
// ::slotted(), ::part() and :host-context() are not modeled.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 400, max: 400, height: {min: 300, max: 300}};
const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const base = `*{box-sizing:border-box;margin:0}html,body,main{${g}}body{background:#fff;color:#000}`;
const run = (body, css = '', options = {}) => analyzeHTML(`<html lang="en"><body><main>${body}</main></body></html>`, {name: 'P', viewport, css: base + css, ...options});
const num = v => { const [n, d = '1'] = String(v).split('/'); return Number(n) / Number(d); };
// [x, y, width, height] at the 400px viewport (each a linear expression in the viewport width).
const size = (r, box) => { const s = r.sizes.find(s => s.box === box); return s && [s.rect.inlineStart, s.rect.blockStart, s.rect.inlineSize, s.rect.blockSize].map(e => num(e.coefficient) * 400 + num(e.constant)); };
const codes = (r, code) => r.diagnostics.filter(d => d.code === code);
const all = r => r.diagnostics.map(d => `${d.code} ${d.box ?? ''} ${d.message}`).join('\n');

test('a shadow root renders in place of the host\'s children, styled by its own <style>', () => {
  const r = run('<div class="h"><template shadowrootmode="open"><style>.in{display:block;height:30px}</style><div class="in"></div></template><span class="light">light</span></div>');
  assert.equal(r.status, 'verified', all(r));
  assert.deepEqual(size(r, '.in'), [0, 0, 400, 30]);
  // The host's child is assigned to no slot: it does not render.
  assert.equal(size(r, '.light'), undefined);
});

test('the document\'s stylesheet does not reach into a shadow tree, nor a shadow tree\'s out of it', () => {
  const r = run('<div class="h"><template shadowrootmode="closed"><style>.x{height:30px} .y{height:5px}</style><div class="x"></div></template></div><div class="y"></div>',
    '.x{height:99px}.y{display:block;height:10px}');
  assert.equal(r.status, 'verified', all(r));
  assert.deepEqual(size(r, '.x'), [0, 0, 400, 30]);
  assert.deepEqual(size(r, '.y'), [0, 30, 400, 10]);
});

test('inherited properties pass from the host into the shadow tree', () => {
  const r = run('<div class="h"><template shadowrootmode="open"><style>.in{height:1em}</style><div class="in"></div></template></div>', '.h{font-size:24px}');
  assert.deepEqual(size(r, '.in'), [0, 0, 400, 24]);
});

test('slots hold the host\'s children assigned to them, in the shadow tree\'s order; an empty slot shows its own content', () => {
  const shadow = '<template shadowrootmode="open"><style>.top{height:10px}</style><div class="top"></div><slot name="b"></slot><slot></slot><slot name="c"><div class="fallback"></div></slot></template>';
  const r = run(`<div class="h">${shadow}<div class="d1"></div><div class="b1" slot="b"></div><div class="d2"></div></div>`, '.d1,.d2,.b1,.fallback{height:20px}');
  assert.equal(r.status, 'verified', all(r));
  assert.deepEqual(size(r, '.top')[1], 0);
  assert.deepEqual(size(r, '.b1')[1], 10);
  assert.deepEqual(size(r, '.d1')[1], 30);
  assert.deepEqual(size(r, '.d2')[1], 50);
  assert.deepEqual(size(r, '.fallback')[1], 70);
});

test('a document rule reaches a slotted child through the host, as in the DOM', () => {
  const shadow = '<template shadowrootmode="open"><div class="wrap"><slot></slot></div></template>';
  const r = run(`<div class="h">${shadow}<div class="k"></div><div class="k2"></div></div>`, '.h > .k{height:20px}.k + .k2{height:7px}.wrap .k{height:99px}');
  assert.equal(r.status, 'verified', all(r));
  assert.deepEqual(size(r, '.k')[3], 20);
  assert.deepEqual(size(r, '.k2')[3], 7);
});

test(':host styles the host from inside; the document\'s rule on the host wins, and loses to an !important :host', () => {
  const host = css => run(`<div class="h"><template shadowrootmode="open"><style>${css}</style></template></div>`, '.h{height:10px}');
  assert.deepEqual(size(host(':host{display:block;width:100px}'), '.h'), [0, 0, 100, 10]);
  assert.deepEqual(size(host(':host(.h){width:50px}'), '.h')[2], 50);
  assert.deepEqual(size(host(':host(.other){width:50px}'), '.h')[2], 400);
  // A more specific :host rule still loses to the document's (the outer context wins for normal declarations).
  assert.deepEqual(size(host(':host(div.h){height:40px}'), '.h')[3], 10);
  assert.deepEqual(size(host(':host{height:40px !important}'), '.h')[3], 40);
  // :host > x selects the shadow root's top-level children.
  const child = run('<div class="h"><template shadowrootmode="open"><style>:host > .c{height:12px}</style><div class="c"></div></template></div>');
  assert.deepEqual(size(child, '.c')[3], 12);
});

test('a cover inside a shadow root occludes the page (the injected ad of #48)', () => {
  // A full-viewport fixed wrapper whose shadow root holds two panels that take the pointer over the article's links.
  const shadow = '<template shadowrootmode="open"><style>:host{position:fixed;inset:0;z-index:3;pointer-events:none}.p{position:absolute;top:0;bottom:0;width:120px;pointer-events:all;background:#eee}.l{left:0}.r{right:0}</style><div class="p l"></div><div class="p r"></div></template>';
  const r = run(`<a class="a1" href="/1">One</a><a class="a2" href="/2">Two</a><div class="ad">${shadow}</div>`,
    'a{display:block;height:20px;color:#000}', {accessibility: true, boxes: {a: {minInlineSize: 30, maxInlineSize: 30, intrinsicBlockSize: 20}}});
  assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED').map(d => d.box).sort(), ['.a1', '.a2'], all(r));
});

test('what is not modeled is Unknown, not silence', () => {
  const host = css => run(`<div class="h"><template shadowrootmode="open"><style>${css}</style><slot></slot></template><div class="k"></div></div>`);
  for (const css of ['::slotted(.k){height:20px}', ':host-context(main){height:20px}'])
    assert.equal(host(css).status, 'unknown', css);
  // A template that cannot be a shadow root (an a cannot host one) stays a template: not rendered.
  const a = run('<a class="h" href="/x"><template shadowrootmode="open"><div class="in"></div></template>x</a>', 'a{display:block}');
  assert.equal(size(a, '.in'), undefined);
  // delegatesfocus changes where focus goes: not modeled.
  assert.equal(run('<div class="h"><template shadowrootmode="open" shadowrootdelegatesfocus><div class="in"></div></template></div>').status, 'unknown');
});
