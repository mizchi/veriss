// ADR-0031 stage 5 in Solid (through veriss-react): an imported child is checked by its summary, in both majors; a tag
// given class, classList or style stays Unknown (it lands on the child's root, which its summary was made without).
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeSolid} from '../src/index.mjs';

const card = `import './card.css';
export function Card(props) {
  return <article class="card"><div class="b">{props.children}</div></article>;
}`;
const page = tag => `import { Card } from './Card';
export default function Page() {
  return <main>${tag}</main>;
}`;
const run = (tag, solid) => {
  const files = {'Card.jsx': card, 'card.css': '.card { min-width: 300px } .b { padding: 0 20px }', 'Page.jsx': page(tag)};
  const resolveModule = s => { const p = s.replace(/^\.\//, ''); for (const n of [p, `${p}.jsx`]) if (Object.hasOwn(files, n)) return {file: n, source: files[n]}; return null; };
  return analyzeSolid(files['Page.jsx'], {solid, file: 'Page.jsx', resolveModule, pageCSS: '*{margin:0}', viewport: {min: 200, max: 1200, height: {min: 480, max: 900}}, assumeText: true});
};
const codes = r => [...new Set([...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];

test('Solid: an imported child is checked by its summary, with the children passed', () => {
  for (const solid of [1, 2]) {
    const r = run('<Card><p class="x">Hi</p></Card>', solid);
    assert.equal(r.status, 'violated', `${solid}: ${codes(r)}`);
    assert.deepEqual(r.states[0].report.diagnostics.filter(d => d.code === 'E_LAYOUT_CHILD_HOST').map(d => d.range.maxExact), ['300']);
  }
});

test('Solid: a tag given class, classList or style stays Unknown', () => {
  for (const tag of ['<Card class="w" />', '<Card classList={{w: true}} />', '<Card style={{width: "900px"}} />'])
    assert.ok(codes(run(tag, 1)).includes('U_SOLID_COMPONENT'), `${tag}: ${codes(run(tag, 1))}`);
});
