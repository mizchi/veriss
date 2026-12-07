import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeReact} from '../src/index.mjs';

// items: <min>..<max> on the element around a .map(): every count in the range is checked (svelte-adapter's
// authored-items.test.mjs has the same cases).
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const css = '.row { display: flex; width: 200px; height: 20px; overflow: hidden; } .i { display: block; flex: none; width: 60px; height: 20px; }';
const row = (attribute = '', inner = '{items.map(item => <i key={item} className="i" />)}') => `export default function Row({ items }: { items: string[] }) {
  return <div className="row"${attribute}>${inner}</div>;
}`;

test('items: 0..4 on the element around .map() checks every count, so the fourth item that overflows is found', () => {
  const r = analyzeReact(row(' data-veriss="items: 0..4"'), {css, pageCSS, viewport});
  assert.equal(r.status, 'violated', JSON.stringify(r.unknowns));
  assert.deepEqual([...new Set(r.states.map(s => s.choices['#map items']))].sort(), [0, 1, 2, 3, 4]);
  assert.notEqual(analyzeReact(row(), {css, pageCSS, viewport}).status, 'violated');
  assert.equal(analyzeReact(row(' data-veriss="items: 1..3"'), {css, pageCSS, viewport}).status, 'verified');
});

test('items on an element whose content is not one .map() is a syntax error', () => {
  const r = analyzeReact(row(' data-veriss="items: 0..4"', '<span>a</span>'), {css, pageCSS, viewport});
  assert.equal(r.status, 'violated');
  assert.ok(r.findings.some(f => f.code === 'E_CONTRACT_SYNTAX' && /\.map\(\)/.test(f.message)), JSON.stringify(r.findings.map(f => f.message)));
});
