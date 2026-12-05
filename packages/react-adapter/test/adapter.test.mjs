import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expandReact, analyzeReact} from '../src/index.mjs';
import {compileStylex, compileLinaria, render} from './ssr.mjs';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
// Structure without class values (StyleX's atomic names differ from the adapter's merged classes).
const shape = html => html.replace(/ class="[^"]*"/g, '').replace(/>\s+</g, '><').trim();
const propsOf = c => Object.fromEntries(Object.entries(c).map(([k, v]) => k.startsWith('#map ') ? [k.slice(5), Array.from({length: v}, (_, i) => i)] : [k, v]));

test('StyleX: conditional props, ternaries and .map are states; merged classes follow the last argument', () => {
  const {states, unknowns, css} = expandReact(fixture('StylexCard.jsx'));
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 3 * 3); // open×wide (wide only matters when open: 3 combos) × {0,1,2} items
  // panel then compact: compact's height 60 wins over panel's 120.
  assert.match(css, /height:60px/);
  const closed = states.find(s => s.choices.open === false);
  const cls = /<div class="([^"]+)"/.exec(closed.html)[1];
  assert.match(css, new RegExp(`\\.${cls}\\{[^}]*height:60px`));
  assert.doesNotMatch(css, new RegExp(`\\.${cls}\\{[^}]*height:120px`));
});

test('StyleX: every state has the structure react-dom/server renders from StyleX\'s own compiled output', async () => {
  const source = fixture('StylexCard.jsx'), {code} = compileStylex(source);
  for (const s of expandReact(source).states) assert.equal(shape(await render(code, propsOf(s.choices))), shape(s.html), JSON.stringify(s.choices));
});

test('StyleX: the wide open panel is the violated state', () => {
  const report = analyzeReact(fixture('StylexCard.jsx'), {pageCSS, viewport});
  assert.equal(report.status, 'violated');
  assert.ok(report.states.filter(s => s.report.status === 'violated').every(s => s.choices.open === true && s.choices.wide === true));
});

test('Linaria: css`` and styled classes, cx() conditions and nesting; markup equals the rendered component', async () => {
  const source = fixture('LinariaCard.jsx'), {states, unknowns, css} = expandReact(source);
  assert.deepEqual(unknowns, []);
  assert.match(css, /\.lx-panel\.active\{background:#eef\}/);
  assert.match(css, /@media \(min-width: 600px\)\{\.lx-panel\{height:80px\}\}/);
  const {code} = await compileLinaria(source);
  // Attribute order and class order do not change what the CSS matches.
  const canon = html => html.replace(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g, (m, tag, attrs) => `<${tag}${[...attrs.matchAll(/\s+([\w-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => k === 'class' ? ` class="${v.split(' ').sort().join(' ')}"` : ` ${k}${v === undefined ? '' : `="${v}"`}`).sort().join('')}>`);
  // Linaria's build hashes class names (ours are lx-name; a hash is 6 to 9 characters): generated classes compare as '#', literal ones as themselves.
  const generated = html => html.replace(/class="([^"]*)"/g, (m, list) => `class="${list.split(' ').map(c => /^lx-/.test(c) || /^[a-z][a-z0-9]{5,8}$/.test(c) && c !== 'active' ? '#' : c).join(' ')}"`);
  for (const s of states) assert.equal(canon(generated(await render(code, propsOf(s.choices)))), canon(generated(s.html)), JSON.stringify(s.choices));
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true});
  assert.deepEqual(report.states.filter(s => s.report.status === 'violated').map(s => s.choices.big), report.states.filter(s => s.report.status === 'violated').map(() => true));
});

test('what the component does not say statically is Unknown', () => {
  for (const [jsx, code] of [
    ['<main><Child /></main>', 'U_REACT_COMPONENT'],
    ['<main className={kind}></main>', 'U_REACT_DYNAMIC_CLASS'],
    ['<main style={s}></main>', 'U_REACT_DYNAMIC_STYLE'],
    ['<main {...rest}></main>', 'U_REACT_SPREAD'],
    ['<main dangerouslySetInnerHTML={{__html: raw}}></main>', 'U_REACT_HTML'],
  ]) assert.ok(expandReact(`export default function C({kind, s, rest, raw}) { return ${jsx}; }`).unknowns.some(u => u.code === code), jsx);
  // Plain classNames with an external stylesheet.
  const report = analyzeReact('export default function C({on}) { return <main className="page"><div className={on ? "a" : "b"} /></main>; }', {pageCSS, viewport, css: '.page{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:20px}.b{height:20px;width:900px}'});
  assert.deepEqual(report.states.filter(s => s.report.status === 'violated').map(s => s.choices), [{on: false}]);
});

test('SVG props: camelCase presentation props become the attributes react-dom renders', async () => {
  const source = `export default function Icon({open}) {
  return <main className="p"><button className="b" type="button" aria-label="Close"><svg className="i" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{open && <path d="M6 6l12 12" fillRule="evenodd" clipRule="evenodd" />}</svg></button></main>;
}`;
  const {states, unknowns} = expandReact(source);
  assert.deepEqual(unknowns, []);
  const canon = html => html.replace(/<(\w+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g, (m, tag, attrs) => `<${tag}${[...attrs.matchAll(/\s+([\w:-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => ` ${k}${v === undefined ? '' : `="${v}"`}`).sort().join('')}>`).replace(/<\/path>/g, '');
  for (const s of states) assert.equal(canon(await render(source, propsOf(s.choices))), canon(s.html), JSON.stringify(s.choices));
});

test('Linaria interpolations: module constants, object members and class references are evaluated like its build', async () => {
  const source = fixture('LinariaSettings.jsx'), {states, unknowns, css} = expandReact(source);
  assert.deepEqual(unknowns, []);
  assert.match(css, /\.lx-page\{[^}]*row-gap:8px;background:#fff;color:#111\}/);
  assert.match(css, /\.lx-Save\{[^}]*width:96px;height:40px;background:#246\}/);
  assert.match(css, /\.lx-wrap > \.lx-row\{color:#111\}/);
  // The real build gives the same declarations.
  const real = await compileLinaria(source);
  for (const decl of ['row-gap:8px', 'width:96px', 'background:#246', 'color:#111']) assert.ok(real.css.includes(decl), decl);
  // A function of props, or an imported value, is not evaluated: Unknown.
  assert.ok(expandReact("import { css } from '@linaria/core';\nimport { size } from './tokens';\nconst a = css`width: ${size};`;\nexport default function A() { return <div className={a} />; }").unknowns.some(u => u.code === 'U_LINARIA_INTERPOLATION'));
});

test('StyleX: a longhand wins over its shorthand in either order (a second rule of higher specificity), with no write conflict', () => {
  const src = `import * as stylex from '@stylexjs/stylex';
const s = stylex.create({ a: { display: 'block', height: 20, paddingBottom: 40, padding: 16 } });
export default function C() { return <main {...stylex.props(s.a)} />; }`;
  const {css} = expandReact(src);
  assert.match(css, /\.(sx-\w+)\{[^}]*padding:16px[^}]*\}\.\1\.\1\{padding-bottom:40px\}/);
  const r = analyzeReact(src, {pageCSS: '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}', viewport: {min: 320, max: 800}});
  assert.ok(!r.states.some(s => s.report.diagnostics.some(d => d.code === 'E_CSS_SHORTHAND_CONFLICT')));
});

test('Linaria: a template literal joining classes with spaces is their class list; a class glued to text stays Unknown', () => {
  const source = `import { css } from '@linaria/core';
const bar = css\`height: 4px;\`;
const on = css\`background: red;\`;
export default function M({active}) { return <div><span className={\`\${bar} \${active ? on : ''} wide\`}></span><span className={\`btn-\${bar}\`}></span></div>; }`;
  const {states, unknowns} = expandReact(source);
  assert.equal(states.length, 2);
  const lists = states.map(s => /<span class="([^"]*)"/.exec(s.html)[1].split(' ').length).sort();
  assert.deepEqual(lists, [2, 3]);
  assert.deepEqual(unknowns.map(u => u.code), ['U_REACT_DYNAMIC_CLASS']);
});

test('props typed as literal unions: their text is each value, and comparisons of them agree with the value', () => {
  const source = `type Props = { status: 'Active' | 'Pending review'; note?: 'x' | 'y' };
export default function Badge({ status, note }: Props) {
  return <div><span className="label">{status}</span>{status === 'Active' && <i className="dot"></i>}<b>{note}</b></div>;
}`;
  const {states, assumptions} = expandReact(source);
  const htmls = states.map(s => s.html).sort();
  assert.equal(states.length, 2);
  assert.ok(htmls.some(h => h.includes('>Pending review<') && !h.includes('dot')), htmls.join('\n'));
  assert.ok(htmls.some(h => h.includes('>Active<') && h.includes('dot')), htmls.join('\n'));
  // An optional prop may be absent: still placeholder text.
  assert.ok(htmls.every(h => h.includes('<b>…</b>')));
  assert.ok(assumptions.some(a => /literal unions \(status\)/.test(a)));
  // props.status reads the same.
  assert.equal(expandReact(`interface P { size: 1 | 2 }\nexport default function C(props: P) { return <p>{props.size}</p>; }`).states.map(s => s.html).sort().join(), '<p>1</p>,<p>2</p>');
});

test('a boolean expression as an aria-/boolean attribute is a state on its condition, shared with classes on it', () => {
  const source = `import { css } from '@linaria/core';
const on = css\`color: blue;\`;
export default function Seg({ range }) { return <div><button role="radio" aria-checked={range === 'day'} className={range === 'day' ? on : ''}>Day</button><input disabled={!range} /></div>; }`;
  const {states, unknowns} = expandReact(source);
  assert.deepEqual(unknowns, []);
  const htmls = states.map(s => s.html);
  // The checked state and its class go together; the false state has neither.
  assert.ok(htmls.some(h => /aria-checked="true" class="[^"]+"/.test(h) || /class="[^"]+"[^>]*aria-checked="true"/.test(h)), htmls.join('\n'));
  assert.ok(htmls.every(h => !/aria-checked="false"[^>]*class="[^"]+"/.test(h) && !/class="[^"]+"[^>]*aria-checked="false"/.test(h)), htmls.join('\n'));
  assert.ok(htmls.some(h => /<input disabled/.test(h)) && htmls.some(h => /<input>|<input\/>|<input \/>/.test(h)), htmls.join('\n'));
  assert.ok(htmls.every(h => !h.includes('"dynamic"')));
});

test('a prop with a literal default ({ label = "…" }): the default is a state of its own', () => {
  const {states} = expandReact(`export default function B({ label = 'Save changes' }) { return <button type="button">{label}</button>; }`);
  assert.deepEqual(states.map(s => s.html).sort(), ['<button type="button">Save changes</button>', '<button type="button">…</button>']);
});

test('components wrapped in forwardRef / memo, and a default export written with `as`, are found', () => {
  const shapes = [
    `import React from 'react'; const Box = React.forwardRef(function Box(props, ref) { return <div ref={ref} className="a">x</div>; }); export default Box;`,
    `import { forwardRef } from 'react'; export const Box = forwardRef((props, ref) => <div className="a">x</div>); export default Box;`,
    `import React from 'react'; const Box = React.memo(function Box() { return <div className="a">x</div>; }); export default Box;`,
    `import React from 'react'; const Inner = React.forwardRef<HTMLDivElement, {}>((props, ref) => <div className="a">x</div>); export default Inner as unknown as React.FC;`,
  ];
  for (const source of shapes) {
    const {states, unknowns} = expandReact(source);
    assert.deepEqual(unknowns, [], source);
    assert.equal(states[0].html, '<div class="a">x</div>', source);
  }
});

test('a JSX child expression other than literal text is the caller\'s content: marked as a children boundary', () => {
  const source = `export default function B({ icon, items }) { return <button className="b">{icon}{items.map(i => i)}<span>x</span></button>; }`;
  const {states} = expandReact(source);
  assert.match(states[0].html, /^<button class="b">…<!--isle-boundary:children-->/);
});

test('checked and selected are written only where React writes them (input, option), like react-dom/server', async () => {
  const {render} = await import('./ssr.mjs');
  const source = `export default function C({ on }) {
  return <div><span checked={on} /><label checked disabled /><input type="checkbox" checked={on} readOnly /><select><option selected={on}>a</option></select><div selected={on} /></div>;
}`;
  const {states} = expandReact(source);
  for (const s of states) {
    assert.doesNotMatch(s.html, /<(?:span|label|div)[^>]*\s(?:checked|selected)\b/, s.html);
    const real = await render(source, s.choices);
    const attrs = html => [...html.matchAll(/<(\w+)([^>]*)>/g)].map(m => `${m[1]}:${[...m[2].matchAll(/\s([\w-]+)/g)].map(x => x[1]).filter(n => ['checked', 'selected', 'disabled', 'readonly', 'readOnly'].includes(n)).map(n => n.toLowerCase()).sort().join(',')}`);
    assert.deepEqual(attrs(s.html), attrs(real), JSON.stringify(s.choices));
  }
});

test('size, span, cols and rows are written only for a positive number, like react-dom/server (values evaluated in the component)', async () => {
  const {render} = await import('./ssr.mjs');
  const source = `const DOT = { small: '8px', large: '12px' };
const PX = { sm: 12, lg: 0 };
export default function C({ size, dot, icon }: { size: 'small' | 'medium'; dot: 'small' | 'large'; icon: 'sm' | 'lg' }) {
  return <div><div size={size} /><span size={DOT[dot]} /><span size={PX[icon]} /><span size={18} /><span size="medium" /><td colSpan={2} /><i span="x" /></div>;
}`;
  const {states} = expandReact(source);
  assert.ok(states.length > 1);
  const attrs = html => [...html.matchAll(/<(\w+)([^>]*)>/g)].map(m => `${m[1]}:${[...m[2].matchAll(/\s(size|span|cols|rows)="([^"]*)"/g)].map(x => `${x[1]}=${x[2]}`).join(',')}`);
  for (const s of states) {
    const real = await render(source.replace(/: \{ size[^}]*\}/, ''), s.choices);
    assert.deepEqual(attrs(s.html), attrs(real), JSON.stringify(s.choices));
  }
});

test('package exports: the resolve-node entry the README imports resolves through the package name', async () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const specifiers = [...readme.matchAll(/from '(veriss-react[^']*)'/g)].map(m => m[1]);
  assert.ok(specifiers.includes('veriss-react/resolve-node'), JSON.stringify(specifiers));
  for (const specifier of specifiers) await import(specifier);
  const {nodeModuleResolver} = await import('veriss-react/resolve-node');
  assert.equal(typeof nodeModuleResolver(), 'function');
});

test('props types: export default forwardRef<Ref, Props>(…) takes its props type from the type arguments', () => {
  const source = `import { forwardRef } from 'react';
type Props = { tone: 'a' | 'b' };
export default forwardRef<HTMLSpanElement, Props>(({ tone }, ref) => <span ref={ref}>{tone}</span>);`;
  const {states, unknowns} = expandReact(source);
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => [s.choices.tone, s.html]).sort(), [['a', '<span>a</span>'], ['b', '<span>b</span>']]);
});

test('a module with a syntax error is a result with its compile error, the imported module\'s naming that file, not an exception', () => {
  const result = analyzeReact('export default function A() {\n  return <div><span></div>;\n}\n');
  assert.deepEqual(result.states, []);
  assert.equal(result.status, 'violated');
  const [error] = result.compileErrors;
  assert.equal(error.line, 2);
  assert.ok(error.column > 0);
  assert.ok(error.code && error.message);
  assert.doesNotMatch(error.message, /\(\d+:\d+\)$/);
  assert.equal(error.file, undefined);
  const imported = analyzeReact("import {B} from './b';\nexport default function A() { return <B>x</B>; }\n", {file: '/x/a.jsx', resolveModule: () => ({file: '/x/b.jsx', source: "import styled from 'styled-components';\nexport const B = styled.div`color: red`;\nconst = ;\n"})});
  assert.deepEqual([imported.compileErrors[0].file, imported.compileErrors[0].line, imported.compileErrors[0].column], ['/x/b.jsx', 3, 7]);
});

test('a Linaria template whose CSS cannot be read is Unknown (U_LINARIA_CSS), as a styled-components one is, not an exception', () => {
  const result = analyzeReact("import {css} from '@linaria/core';\nconst a = css`\n  color: red;\n  .x { color: blue;\n`;\nexport default function A() { return <div className={a}>x</div>; }\n");
  assert.ok(result.unknowns.some(u => u.code === 'U_LINARIA_CSS' && /\ba\b/.test(u.message)), JSON.stringify(result.unknowns));
  assert.equal(result.states.length, 1);
});

test('a static style={{}} on an inline element inside text is checked like a class: edges or a display there are Unknown', () => {
  const run = jsx => analyzeReact(`export default function C() { return <p className="t">ab ${jsx} ef</p>; }`, {pageCSS, viewport, assumeText: true, css: '.t{width:60px}'});
  const codes = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.code));
  for (const jsx of ['<span style={{paddingLeft: 10}}>cd</span>', '<span style={{marginRight: "4px"}}>cd</span>', '<a href="/x" style={{display: "inline-block"}}>cd</a>', '<b style={{whiteSpace: "nowrap"}}>cd</b>']) {
    const r = run(jsx);
    assert.equal(r.status, 'unknown', jsx);
    assert.ok(codes(r).includes('U_LAYOUT_INLINE'), `${jsx}: ${codes(r)}`);
  }
  // A style that leaves the line alone.
  assert.equal(run('<span style={{color: "red"}}>cd</span>').status, 'verified');
});

test('an img sized only by a value bound at run time is Unknown for E_LAYOUT_IMAGE_SIZE_UNDECLARED, neither verified nor an error', () => {
  const css = '*{margin:0;box-sizing:border-box}.v{display:block;overflow:hidden;width:300px;height:170px}img{display:block}';
  const options = {css, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, images: {'/a.png': {width: 200, height: 100}}};
  const of = jsx => analyzeReact(`export default function C({w, h}) { return <div className="v">${jsx}</div>; }`, options);
  for (const jsx of ['<img src="/a.png" alt="" width={w} height={h} />', '<img src="/a.png" alt="" style={{width: w, height: h}} />']) {
    const r = of(jsx);
    assert.equal(r.status, 'unknown', jsx);
    assert.ok(!r.findings.some(f => f.code === 'E_LAYOUT_IMAGE_SIZE_UNDECLARED'), jsx);
  }
  assert.equal(of('<img src="/a.png" alt="" />').status, 'violated');
});
