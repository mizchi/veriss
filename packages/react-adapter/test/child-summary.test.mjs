// ADR-0031 stage 5: the components a React component renders, resolved through resolveModule (relative imports and the
// module's own functions), are summarized from the leaves and each tag is checked by its child's summary. The plain
// stylesheets the graph imports are the page's (a bundle ships them all). A tag given a className, a style or a spread
// stays Unknown (the parent's class lands on the child's root). The reference is the same markup written inline.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeReact} from '../src/index.mjs';

const pageCSS = '*{margin:0}';
const viewport = {min: 200, max: 1200, height: {min: 480, max: 900}};
const resolver = files => (specifier, importer) => {
  const path = specifier.replace(/^\.\//, '');
  for (const name of [path, `${path}.jsx`, `${path}.tsx`]) if (Object.hasOwn(files, name)) return {file: name, source: files[name]};
  return null;
};
const run = (files, entry, more = {}) => analyzeReact(files[entry], {file: entry, resolveModule: resolver(files), pageCSS, viewport, assumeText: true, ...more});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
const errorRanges = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'error').map(d => [d.range.min, d.range.max]));

const card = `import './card.css';
export function Card() {
  return <article className="card"><p className="t">Hi</p></article>;
}`;
const cardCSS = '.card { min-width: 300px; }';

test('an imported child is checked by its summary: too narrow is E_LAYOUT_CHILD_HOST at the tag, where the inline markup overflows', () => {
  const files = {'Card.jsx': card, 'card.css': cardCSS, 'Page.jsx': `import { Card } from './Card';
export default function Page() {
  return <main className="p"><Card /></main>;
}`};
  const r = run(files, 'Page.jsx');
  assert.ok(!codes(r).includes('U_REACT_COMPONENT'), JSON.stringify(codes(r)));
  const found = r.states[0].report.diagnostics.find(d => d.code === 'E_LAYOUT_CHILD_HOST');
  assert.ok(found, JSON.stringify(codes(r)));
  assert.equal(found.line, 3);
  const inline = run({'Page.jsx': `import './card.css';
export default function Page() {
  return <main className="p"><article className="card"><p className="t">Hi</p></article></main>;
}`, 'card.css': cardCSS}, 'Page.jsx');
  assert.equal(inline.status, 'violated');
  assert.deepEqual(errorRanges(r).map(([, max]) => max), [300]);
});

test('a child of the same module is summarized too; one given className, style or a spread stays Unknown', () => {
  const page = tag => `function Card() {
  return <article className="card"><p className="t">Hi</p></article>;
}
export default function Page(props) {
  return <main className="p">${tag}</main>;
}`;
  const files = tag => ({'Page.jsx': page(tag), 'card.css': cardCSS});
  const plain = run(files('<Card />'), 'Page.jsx', {css: '.card { min-width: 100px; }'});
  assert.equal(plain.status, 'verified', JSON.stringify(codes(plain)));
  for (const tag of ['<Card className="wide" />', '<Card style={{width: 900}} />', '<Card {...props} />']) {
    const r = run(files(tag), 'Page.jsx', {css: '.card { min-width: 100px; }'});
    assert.ok(codes(r).includes('U_REACT_COMPONENT'), `${tag}: ${codes(r)}`);
    assert.notEqual(r.status, 'verified', tag);
  }
});

test('the children passed are checked at the width of the slot; a rule of the child that reaches them is Unknown', () => {
  const frame = css => ({'Frame.jsx': `import './frame.css';
export function Frame({ children }) {
  return <section className="frame"><div className="body">{children}</div></section>;
}`, 'frame.css': css, 'Page.jsx': `import { Frame } from './Frame';
export default function Page() {
  return <main className="p"><Frame><div className="wide">x</div></Frame></main>;
}`});
  const css = '.body { padding: 0 50px; } .wide { width: 300px; }';
  const r = run(frame(css), 'Page.jsx');
  assert.equal(r.status, 'violated', JSON.stringify(codes(r)));
  assert.deepEqual(errorRanges(r).map(([, max]) => max), [400]);
  // .frame .wide reaches the children through the child's markup: the children were analysed apart from it.
  const reached = run(frame('.body { padding: 0 50px; } .frame .wide { width: 300px; }'), 'Page.jsx');
  assert.ok(codes(reached).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(reached)));
  assert.notEqual(reached.status, 'verified');
});

test('summaries never verify what the same markup written inline finds violated or Unknown', () => {
  const child = `import './card.css';
export function Card() {
  return <article className="card"><p className="t">Hi</p></article>;
}`;
  let compared = 0;
  for (const [childCSS, parentCSS] of [['.card { width: 300px; }', ''], ['.card { padding: 0 150px; }', '.p { display: flex; }'], ['.card { display: grid; grid-template-columns: 250px; }', '.p { padding: 0 20px; }'],
    ['.card { width: 50%; }', '.p { display: grid; grid-template-columns: 1fr 1fr; }'], ['', 'main p { padding: 0 300px; }'], ['.card { width: 100px; }', '.p { width: 50px; overflow: hidden; }'],
    ['.card { width: 100px; }', '.p { display: grid; grid-template-columns: minmax(0, 1fr) auto; }'], ['', '.t { width: 900px; }']]) {
    const files = {'Card.jsx': child, 'card.css': childCSS, 'page.css': parentCSS, 'Page.jsx': `import './page.css';
import { Card } from './Card';
export default function Page() {
  return <main className="p"><Card /></main>;
}`};
    const inline = {'card.css': childCSS, 'page.css': parentCSS, 'Page.jsx': `import './page.css';
import './card.css';
export default function Page() {
  return <main className="p"><article className="card"><p className="t">Hi</p></article></main>;
}`};
    const r = run(files, 'Page.jsx'), e = run(inline, 'Page.jsx');
    compared++;
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', `${childCSS} / ${parentCSS}: inline ${e.status} ${codes(e)}`);
  }
  assert.equal(compared, 8);
});

test('markup passed in another prop than children (a render prop, a named slot) keeps the tag Unknown', () => {
  for (const value of ['{<div className="wide">x</div>}', '{<>x</>}', '{() => <div className="wide">x</div>}']) {
    const files = {'Frame.jsx': `export function Frame({ header }) {
  return <section className="f">{typeof header === 'function' ? header() : header}</section>;
}`, 'page.css': '.wide { width: 900px; }', 'Page.jsx': `import './page.css';
import { Frame } from './Frame';
export default function Page() {
  return <main><Frame header=${value} /></main>;
}`};
    const r = run(files, 'Page.jsx');
    assert.ok(codes(r).includes('U_REACT_COMPONENT'), `${value}: ${codes(r)}`);
    assert.notEqual(r.status, 'verified', value);
  }
});

test('a tag whose name the component binds itself (a prop, a callback parameter) is not the module\'s child: Unknown, not its summary', () => {
  const page = body => `function Card() {
  return <article className="card"><p className="t">Hi</p></article>;
}
${body}`;
  const css = {css: '.card { min-width: 100px; }'};
  for (const body of ['export default function Page({ Card }) {\n  return <main className="p"><Card /></main>;\n}',
    'export default function Page({ items }) {\n  return <main className="p">{items.map(Card => <Card />)}</main>;\n}']) {
    const r = run({'Page.jsx': page(body), 'card.css': cardCSS}, 'Page.jsx', css);
    assert.ok(codes(r).includes('U_REACT_COMPONENT'), `${body}: ${codes(r)}`);
    assert.notEqual(r.status, 'verified', body);
  }
  // (the control: the module's Card itself is checked by its summary)
  const own = run({'Page.jsx': page('export default function Page() {\n  return <main className="p"><Card /></main>;\n}'), 'card.css': cardCSS}, 'Page.jsx', css);
  assert.equal(own.status, 'verified', JSON.stringify(codes(own)));
});

test('a tag the summary path rejects is not checked by the summary in core either: a style that may undo the child\'s min-width stays Unknown', () => {
  const files = tag => ({'Card.jsx': `import './card.css';
export function Card(props) {
  return <article className="card" {...props}><p className="t">Hi</p></article>;
}`, 'card.css': cardCSS, 'Page.jsx': `import { Card } from './Card';
export default function Page() {
  return <main className="p">${tag}</main>;
}`});
  const host = {pageCSS: `${pageCSS} .p { width: 200px; }`};
  const r = run(files('<Card style={{minWidth: 0}} />'), 'Page.jsx', host);
  assert.ok(codes(r).includes('U_REACT_COMPONENT'), JSON.stringify(codes(r)));
  assert.ok(!codes(r).includes('E_LAYOUT_CHILD_HOST'), JSON.stringify(codes(r)));
  assert.equal(r.status, 'unknown');
  // (the control: a sibling use given nothing is still checked by the summary, too wide for the 200px host)
  const both = run(files('<Card style={{minWidth: 0}} /><Card />'), 'Page.jsx', host);
  assert.ok(codes(both).includes('E_LAYOUT_CHILD_HOST'), JSON.stringify(codes(both)));
  assert.equal(both.states[0].report.diagnostics.filter(d => d.code === 'E_LAYOUT_CHILD_HOST').length, 1);
});

test('a non-children prop that reads a value the analysis cannot show to be no markup keeps the tag Unknown', () => {
  const files = value => ({'Frame.jsx': `export function Frame({ header }) {
  return <section className="f">{header}</section>;
}`, 'Page.jsx': `import { Frame } from './Frame';
const title = 'Hello';
export default function Page({ label }) {
  const header = <div style={{width: 900}} />;
  return <main><Frame header=${value} /></main>;
}`});
  for (const value of ['{header}', '{label}', '{() => header}']) {
    const r = run(files(value), 'Page.jsx');
    assert.ok(codes(r).includes('U_REACT_COMPONENT'), `${value}: ${codes(r)}`);
    assert.notEqual(r.status, 'verified', value);
  }
  // (the control: a literal, or a constant that is a string, is no markup: the tag is checked by the summary)
  for (const value of ['"Hello"', '{title}', '{3}']) {
    const r = run(files(value), 'Page.jsx');
    assert.ok(!codes(r).includes('U_REACT_COMPONENT'), `${value}: ${codes(r)}`);
  }
});

test('a contract written on a summarized tag is still reported: noshift is E_SCOPE_CONTRACT, a retired attribute E_CONTRACT_SYNTAX', () => {
  const files = tag => ({'Card.jsx': card, 'card.css': cardCSS, 'Page.jsx': `import { Card } from './Card';
export default function Page() {
  return <main className="p">${tag}</main>;
}`});
  const noshift = run(files('<Card data-veriss="noshift: panel" />'), 'Page.jsx');
  assert.ok(codes(noshift).includes('E_SCOPE_CONTRACT'), JSON.stringify(codes(noshift)));
  const retired = run(files('<Card data-noshift="panel" />'), 'Page.jsx');
  assert.ok(codes(retired).includes('E_CONTRACT_SYNTAX'), JSON.stringify(codes(retired)));
  // (the control: the plain tag carries neither)
  const plain = run(files('<Card />'), 'Page.jsx');
  assert.ok(!codes(plain).some(c => ['E_SCOPE_CONTRACT', 'E_CONTRACT_SYNTAX'].includes(c)), JSON.stringify(codes(plain)));
});

test('the stylesheets of a child imported through a barrel (export … from) are the page\'s', () => {
  const files = {'Card.jsx': card, 'card.css': cardCSS, 'index.js': `export { Card } from './Card';`, 'Page.jsx': `import { Card } from './index';
export default function Page() {
  return <main className="p"><Card /></main>;
}`};
  const barrel = analyzeReact(files['Page.jsx'], {file: 'Page.jsx', pageCSS, viewport, assumeText: true, resolveModule: (spec) => {
    const path = spec.replace(/^\.\//, '');
    for (const name of [path, `${path}.jsx`, `${path}.js`]) if (Object.hasOwn(files, name)) return {file: name, source: files[name]};
    return null;
  }});
  assert.ok(barrel.states[0].report.diagnostics.some(d => d.code === 'E_LAYOUT_CHILD_HOST'), JSON.stringify(codes(barrel)));
});

test('an import type is erased: the stylesheets its module imports are not the page\'s; one of type specifiers only is Unknown', () => {
  const files = {'types.ts': `import './types.css';\nexport type Props = { a: string };`, 'types.css': '.p { min-width: 900px; }'};
  const page = imports => `${imports}
export default function Page() {
  return <main className="p">x</main>;
}`;
  const resolve = spec => { const path = spec.replace(/^\.\//, ''); for (const name of [path, `${path}.ts`]) if (Object.hasOwn(files, name)) return {file: name, source: files[name]}; return null; };
  const run_ = imports => analyzeReact(page(imports), {file: 'Page.jsx', pageCSS, viewport, assumeText: true, resolveModule: resolve});
  const erased = run_("import type { Props } from './types';\nexport type { Props as P } from './types';");
  assert.equal(erased.status, 'verified', JSON.stringify(codes(erased)));
  // (a TypeScript compiler drops an import of type specifiers only, but keeps it under verbatimModuleSyntax)
  const inline = run_("import { type Props } from './types';");
  assert.ok(codes(inline).includes('U_REACT_STYLESHEET'), JSON.stringify(codes(inline)));
  assert.equal(inline.status, 'unknown');
  // (the control: a runtime import of the same module brings its stylesheet)
  for (const imports of ["import './types';", "import { type Props } from './types';\nimport './types';"]) {
    const runtime = run_(imports);
    assert.equal(runtime.status, 'violated', `${imports}: ${codes(runtime)}`);
    assert.ok(!codes(runtime).includes('U_REACT_STYLESHEET'), imports);
  }
});
