// W_REACT_PROP_LEAK (#26): a prop that reaches a DOM element without being an HTML or SVG attribute there (or React's
// own name for one). React writes it, or warns about it, at run time; styled-components v6 forwards every prop but the
// transient ones, so a prop meant for the styles (<Fill percentage={40}>) lands on the element.
// The expectations come from React itself: each attribute is rendered with react-dom/server in development, and a
// leak is what React warns about, or writes as an attribute that is neither HTML nor SVG. (React warns once per name
// and process: the generated table's check renders every name, so it runs in its own file, react-dom-names.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {expandReact, analyzeReact} from '../src/index.mjs';

const require = createRequire(import.meta.url);

// One attribute per element, so React's once-per-name warnings are each seen once (the names differ).
const attrs = [
  ['div', 'isDragging', '{true}'], ['div', 'filesDraggedOver', '{3}'], ['div', 'percentage', '{40}'], ['div', 'position', '"top"'],
  ['div', 'error', '{false}'], ['div', 'expanded', '{false}'], ['div', 'title', '{false}'], ['div', 'hidden', '{false}'],
  ['div', 'tabindex', '"0"'], ['div', 'borderColor', '"red"'], ['div', 'translate', '"no"'], ['img', 'loading', '"lazy"'],
  ['div', 'popover', '"auto"'], ['div', 'aria-label', '"x"'], ['div', 'data-id', '"1"'], ['div', 'id', '"a"'], ['svg', 'viewBox', '"0 0 1 1"'],
  ['svg', 'strokeWidth', '"2"'], ['div', 'tabIndex', '{0}'], ['label', 'htmlFor', '"a"'], ['my-el', 'fooBar', '"x"'], ['div', 'role', '"note"'],
  ['input', 'readOnly', '{false}'], ['div', 'draggable', '{false}'], ['div', 'inert', '{true}'], ['div', 'variant', '"big"'],
];
const leaksOf = source => {
  const r = expandReact(source, {});
  return r.propLeaks ?? [];
};

test('a prop is a leak exactly where React warns about it or writes a name that is not an attribute', async () => {
  process.env.NODE_ENV = 'development';
  const {renderToStaticMarkup} = require('react-dom/server');
  const {createElement} = require('react');
  const {htmlElementAttributes} = await import('html-element-attributes');
  const {svgElementAttributes} = await import('svg-element-attributes');
  // (role is ARIA in HTML's, not in the HTML attribute index)
  const known = new Set([...Object.values(htmlElementAttributes).flat(), ...Object.values(svgElementAttributes).flat(), 'role']);
  const body = attrs.map(([tag, name, value]) => `<${tag} ${name}=${value} />`).join('');
  const source = `export default function C() { return <main>${body}</main>; }`;
  const found = new Set(leaksOf(source).map(l => l.prop));
  for (const [tag, name, value] of attrs) {
    const props = {[name]: value === '{true}' ? true : value === '{false}' ? false : /^\{\d+\}$/.test(value) ? Number(value.slice(1, -1)) : value.slice(1, -1)};
    let warned = false;
    const original = console.error;
    console.error = () => { warned = true; };
    let html;
    try { html = renderToStaticMarkup(createElement(tag, props)); } finally { console.error = original; }
    const written = [...html.matchAll(/\s([^\s=>]+)(?:="[^"]*")?/g)].map(m => m[1]);
    const strange = !tag.includes('-') && written.some(a => !known.has(a.toLowerCase()) && !known.has(a) && !/^(?:aria|data)-/.test(a));
    assert.equal(found.has(name), warned || strange, `<${tag} ${name}=${value}>: React ${warned ? 'warns' : 'does not warn'}${strange ? `, writes ${html}` : ''}`);
  }
});

test('the finding says what React does, at the JSX attribute', () => {
  const source = `export default function C() {
  return <div>
    <div isDragging />
    <div percentage={40} />
    <div error={false} />
    <div tabindex="0" />
  </div>;
}`;
  const byProp = Object.fromEntries(leaksOf(source).map(l => [l.prop, l]));
  assert.deepEqual(Object.keys(byProp).sort(), ['error', 'isDragging', 'percentage', 'tabindex']);
  assert.equal(byProp.isDragging.line, 3);
  assert.equal(byProp.isDragging.column, 10);
  assert.match(byProp.isDragging.message, /React warns "React does not recognize the `isDragging` prop on a DOM element" and leaves it out/);
  assert.match(byProp.percentage.message, /React writes percentage="40" on <div>, which is not an HTML attribute/);
  assert.match(byProp.error.message, /React warns "Received `false` for a non-boolean attribute `error`" and leaves it out/);
  assert.match(byProp.tabindex.message, /React warns "Invalid DOM property `tabindex`. Did you mean `tabIndex`\?"/);
});

test('a styled element: transient and filtered props are not leaks; the others say how to keep them off the DOM', () => {
  const source = `import styled from 'styled-components';
const Fill = styled.div\`width: \${p => p.percentage}%;\`;
const Thumb = styled.div.withConfig({ shouldForwardProp: prop => !['isDragging'].includes(prop) })\`opacity: \${p => p.isDragging ? 0.5 : 1};\`;
export default function C({dragging}) {
  return <section><Fill percentage={40} $tone="a" title="t" /><Thumb isDragging={dragging} borderColor="red" /></section>;
}`;
  const leaks = leaksOf(source);
  assert.deepEqual(leaks.map(l => l.prop).sort(), ['borderColor', 'percentage']);
  const fill = leaks.find(l => l.prop === 'percentage');
  assert.equal(fill.component, 'Fill');
  assert.match(fill.message, /Fill passes it on to the DOM \(styled-components forwards every prop but transient ones\): name it \$percentage, or leave it out with \.withConfig\(\{ shouldForwardProp \}\)/);
});

test('analyzeReact reports the leaks as W_REACT_PROP_LEAK warnings at their lines', () => {
  const report = analyzeReact(`export default function C() {
  return <div className="a" percentage={40} />;
}`, {name: 'C', viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, pageCSS: '*{margin:0}'});
  const leak = report.findings.find(f => f.code === 'W_REACT_PROP_LEAK');
  assert.ok(leak, JSON.stringify(report.findings.map(f => f.code)));
  assert.equal(leak.severity, 'warning');
  assert.equal(leak.line, 2);
  assert.equal(leak.prop, 'percentage');
});
