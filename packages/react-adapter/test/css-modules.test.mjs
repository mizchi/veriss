import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expandReact, analyzeReact} from '../src/index.mjs';

const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
// CSS module files by specifier ('./x.module.css'), read through resolveModule as the bundler would resolve them
const modules = files => specifier => Object.hasOwn(files, specifier) ? {file: specifier.slice(2), source: files[specifier]} : null;
const classOf = (html, tag) => new RegExp(`<${tag} class="([^"]+)"`).exec(html)?.[1].split(' ');

test('CSS Modules: styles.x is the module\'s class, scoped to the module; its CSS is the analysis\'s', () => {
  const source = `import styles from './Card.module.css';
export default function Card(props) { return <div className={styles.card}><h2 className={props.big ? styles['title-big'] : styles.title}>t</h2></div>; }`;
  const {states, css, unknowns} = expandReact(source, {file: 'Card.jsx', resolveModule: modules({'./Card.module.css': '.card { display: grid; }\n.title { font-size: 12px; }\n.title-big { font-size: 20px; }\n'})});
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2);
  const big = states.find(s => s.choices['props.big'] === true || s.choices.big === true);
  assert.deepEqual(classOf(big.html, 'div'), ['cm-Card-card']);
  assert.deepEqual(classOf(big.html, 'h2'), ['cm-Card-title-big']);
  assert.match(css, /\.cm-Card-card\{display:grid\}/);
  assert.match(css, /\.cm-Card-title-big\{font-size:20px\}/);
});

test('CSS Modules: a selector whose combinator the markup does not hold is reported at its line in the module', () => {
  const source = `import styles from './List.module.css';
export default function List() { return <ul className={styles.list}><li><span className={styles.item}>x</span></li></ul>; }`;
  const css = '.list {\n  display: grid;\n}\n.list > .item {\n  color: red;\n}\n.unused {\n  color: blue;\n}\n';
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true, file: 'List.jsx', resolveModule: modules({'./List.module.css': css})});
  const relation = report.selectors.warnings.find(w => w.code === 'W_CSS_SELECTOR_RELATION');
  assert.ok(relation, JSON.stringify(report.selectors.warnings));
  assert.deepEqual([relation.file, relation.line], ['List.module.css', 4]);
  const unmatched = report.selectors.warnings.find(w => w.code === 'W_CSS_SELECTOR_UNMATCHED');
  assert.ok(unmatched, JSON.stringify(report.selectors.warnings));
  assert.deepEqual([unmatched.file, unmatched.line], ['List.module.css', 7]);
});

test('CSS Modules: nested rules (CSS nesting) are the module\'s too, their relations checked', () => {
  const source = `import styles from './Nav.module.css';
export default function Nav() { return <nav className={styles.nav}><div><a className={styles.link}>x</a></div></nav>; }`;
  const css = '.nav {\n  display: flex;\n  & > .link {\n    color: red;\n  }\n}\n';
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true, file: 'Nav.jsx', resolveModule: modules({'./Nav.module.css': css})});
  const relation = report.selectors.warnings.find(w => w.code === 'W_CSS_SELECTOR_RELATION');
  assert.ok(relation, JSON.stringify(report.selectors.warnings));
  assert.deepEqual([relation.file, relation.line], ['Nav.module.css', 3]);
});

test('CSS Modules: a class the module does not define is an error at the line that reads it', () => {
  const source = `import styles from './Box.module.css';
export default function Box() {
  return <div className={styles.bxo} />;
}`;
  const report = analyzeReact(source, {pageCSS, viewport, file: 'Box.jsx', resolveModule: modules({'./Box.module.css': '.box { display: block; }\n'})});
  const e = report.findings.find(f => f.code === 'E_CSS_MODULE_CLASS');
  assert.ok(e, JSON.stringify(report.findings.map(f => f.code)));
  assert.equal(e.line, 3);
  assert.match(e.message, /bxo/);
  assert.equal(report.status, 'violated');
});

test('CSS Modules: a dashed class read in camelCase depends on the bundler\'s localsConvention: Unknown', () => {
  const source = `import styles from './Box.module.css';\nexport default function Box() { return <div className={styles.boxWide} />; }`;
  const {unknowns} = expandReact(source, {file: 'Box.jsx', resolveModule: modules({'./Box.module.css': '.box-wide { display: block; }\n'})});
  assert.ok(unknowns.some(u => u.code === 'U_CSS_MODULES' && /localsConvention/.test(u.message)), JSON.stringify(unknowns));
});

test('CSS Modules: composes adds the composed classes, from the module, another module or global', () => {
  const source = `import styles from './Btn.module.css';\nexport default function Btn() { return <button className={styles.primary}>x</button>; }`;
  const {states, css, unknowns} = expandReact(source, {file: 'Btn.jsx', resolveModule: modules({
    './Btn.module.css': '.base { padding: 4px; }\n.primary {\n  composes: base;\n  composes: ring from \'./Ring.module.css\';\n  composes: legacy from global;\n  color: red;\n}\n',
    './Ring.module.css': '.ring { outline: 1px solid; }\n',
  })});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(classOf(states[0].html, 'button').sort(), ['cm-Btn-base', 'cm-Btn-primary', 'cm-Ring-ring', 'legacy']);
  assert.match(css, /\.cm-Ring-ring\{outline:1px solid\}/);
  assert.doesNotMatch(css, /composes/);
});

test('CSS Modules: :global(…) reaches past the component; a rule with no class of the module is global', () => {
  const source = `import styles from './Panel.module.css';\nexport default function Panel() { return <section className={styles.panel}><p>x</p></section>; }`;
  const css = ':global(.dark) .panel {\n  color: white;\n}\np {\n  margin: 0;\n}\n';
  const report = analyzeReact(source, {pageCSS, viewport, file: 'Panel.jsx', resolveModule: modules({'./Panel.module.css': css})});
  const codes = report.findings.map(f => f.code);
  assert.ok(codes.includes('E_SCOPE_ESCAPE'), JSON.stringify(codes));
  assert.ok(codes.includes('E_SCOPE_GLOBAL'), JSON.stringify(codes));
});

test('CSS Modules: a keyframes name is local, and so is the animation that names it', () => {
  const source = `import styles from './Spin.module.css';\nexport default function Spin() { return <i className={styles.spin} />; }`;
  const {css} = expandReact(source, {file: 'Spin.jsx', resolveModule: modules({'./Spin.module.css': '@keyframes turn { to { rotate: 1turn; } }\n.spin { animation: turn 1s linear; }\n'})});
  assert.match(css, /@keyframes cm-Spin-turn/);
  assert.match(css, /animation:cm-Spin-turn 1s linear/);
});

test('CSS Modules: @value and an unresolved module are Unknown', () => {
  const {unknowns} = expandReact(`import styles from './V.module.css';\nexport default function V() { return <i className={styles.v} />; }`, {file: 'V.jsx', resolveModule: modules({'./V.module.css': '@value primary: red;\n.v { color: primary; }\n'})});
  assert.ok(unknowns.some(u => u.code === 'U_CSS_MODULES' && /@value/.test(u.message)), JSON.stringify(unknowns));
  const missing = expandReact(`import styles from './Gone.module.css';\nexport default function V() { return <i className={styles.v} />; }`, {file: 'V.jsx', resolveModule: () => null});
  assert.ok(missing.unknowns.some(u => u.code === 'U_CSS_MODULES' && /Gone\.module\.css/.test(u.message)), JSON.stringify(missing.unknowns));
});

test('CSS Modules: without resolveModule, a module next to the file is read from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-'));
  writeFileSync(join(dir, 'Tag.module.css'), '.tag { display: inline-block; }\n');
  const {states, unknowns} = expandReact(`import styles from './Tag.module.css';\nexport default function Tag() { return <span className={styles.tag} />; }`, {file: join(dir, 'Tag.jsx')});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(classOf(states[0].html, 'span'), ['cm-Tag-tag']);
});

test('CSS Modules: lint says a module rule\'s warning at the module\'s file and line, with the classes as written', async () => {
  const {lint} = await import('veriss-adapter-core');
  const source = `import styles from './List.module.css';
export default function List() { return <ul className={styles.list}><li><span className={styles.item}>x</span></li></ul>; }`;
  const css = '.list {\n  display: grid;\n}\n.list > .item {\n  color: red;\n}\n';
  const result = analyzeReact(source, {pageCSS, viewport, selectors: true, file: '/src/List.jsx', resolveModule: specifier => specifier === './List.module.css' ? {file: '/src/List.module.css', source: css} : null});
  const w = lint(result, {file: 'List.jsx', source}).find(m => m.code === 'W_CSS_SELECTOR_RELATION');
  assert.ok(w);
  assert.deepEqual([w.file, w.line], ['/src/List.module.css', 4]);
  assert.match(w.message, /^\.list > \.item: /);
});

test('CSS Modules: styles[prop] of a literal-union prop is a state per value; a named import is the class', () => {
  const resolveModule = modules({'./T.module.css': '.info { color: blue; }\n.warn { color: orange; }\n.card { display: block; }\n'});
  const tone = expandReact(`import styles from './T.module.css';\nexport default function T(props: { tone: 'info' | 'warn' }) { return <p className={cx(styles.card, styles[props.tone])} />; }`, {file: 'T.tsx', resolveModule});
  assert.deepEqual(tone.unknowns, []);
  assert.deepEqual(tone.states.map(s => s.html).sort(), ['<p class="cm-T-card cm-T-info"></p>', '<p class="cm-T-card cm-T-warn"></p>']);
  const named = expandReact(`import { card } from './T.module.css';\nexport default function T() { return <p className={card} />; }`, {file: 'T.tsx', resolveModule});
  assert.deepEqual(named.states.map(s => s.html), ['<p class="cm-T-card"></p>']);
});

// From the review of the first version

test('CSS Modules: a selector list is one rule per selector, so & in a nested rule is each of them', () => {
  const source = `import styles from './L.module.css';\nexport default function L() { return <div className={styles.a}><p className={styles.c}>x</p></div>; }`;
  const css = '.a, .b {\n  & > .c {\n    color: red;\n  }\n}\n';
  const out = expandReact(source, {file: 'L.jsx', resolveModule: modules({'./L.module.css': css})});
  assert.doesNotMatch(out.css, /\.cm-L-a, \.cm-L-b > /);
  assert.match(out.css, /\.cm-L-a > \.cm-L-c\{color:red\}/);
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true, file: 'L.jsx', resolveModule: modules({'./L.module.css': css})});
  // (.c is there, under .a: .b > .c is the relation that does not hold, at the nested rule's line in the module)
  const w = report.selectors.warnings.find(x => x.selector === '.cm-L-b > .cm-L-c');
  assert.ok(w, JSON.stringify(report.selectors.warnings));
  assert.deepEqual([w.code, w.file, w.line], ['W_CSS_SELECTOR_RELATION', 'L.module.css', 2]);
});

test('CSS Modules: a class in a part of the module that is not read is Unknown when read, not an error', () => {
  const source = `import styles from './C.module.css';\nexport default function C() { return <div className={styles.card} />; }`;
  const report = analyzeReact(source, {pageCSS, viewport, file: 'C.jsx', resolveModule: modules({'./C.module.css': '@layer components {\n  .card { display: grid; }\n}\n'})});
  assert.ok(!report.findings.some(f => f.code === 'E_CSS_MODULE_CLASS'), JSON.stringify(report.findings.map(f => f.code)));
  assert.ok(report.unknowns.some(u => u.code === 'U_CSS_MODULES' && /styles\.card/.test(u.message)), JSON.stringify(report.unknowns));
});

test('CSS Modules: a computed key of a clsx object is the module class', () => {
  const source = `import styles from './N.module.css';\nexport default function N(props) { return <a className={clsx(styles.link, { [styles.active]: props.active })}>x</a>; }`;
  const {states, unknowns} = expandReact(source, {file: 'N.jsx', resolveModule: modules({'./N.module.css': '.link { color: blue; }\n.active { color: red; }\n'})});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => s.html).sort(), ['<a class="cm-N-link cm-N-active">x</a>', '<a class="cm-N-link">x</a>']);
});

test('CSS Modules: an id selector in a module is scoped by the bundler, which is not modeled: Unknown', () => {
  const source = `import styles from './M.module.css';\nexport default function M() { return <div id="main" className={styles.box} />; }`;
  const out = expandReact(source, {file: 'M.jsx', resolveModule: modules({'./M.module.css': '#main { width: 2000px; }\n.box { display: block; }\n'})});
  assert.doesNotMatch(out.css, /#main/);
  assert.ok(out.unknowns.some(u => u.code === 'U_CSS_MODULES' && /#main/.test(u.message)), JSON.stringify(out.unknowns));
});

test('CSS Modules: composing one class through two others is not a cycle', () => {
  const source = `import styles from './D.module.css';\nexport default function D() { return <i className={styles.a} />; }`;
  const {states, unknowns} = expandReact(source, {file: 'D.jsx', resolveModule: modules({'./D.module.css': '.base { color: red; }\n.b { composes: base; }\n.c { composes: base; }\n.a { composes: b c; }\n'})});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(classOf(states[0].html, 'i').sort(), ['cm-D-a', 'cm-D-b', 'cm-D-base', 'cm-D-c']);
});

test('CSS Modules: two modules whose renamed classes would be the same get different classes', () => {
  const source = `import a from './a.module.css';\nimport ab from './a-b.module.css';\nexport default function X() { return <div className={a['b-c']}><p className={ab.c}>x</p></div>; }`;
  const {states} = expandReact(source, {file: 'X.jsx', resolveModule: modules({'./a.module.css': '.b-c { display: none; }\n', './a-b.module.css': '.c { color: red; }\n'})});
  const [outer] = classOf(states[0].html, 'div'), [inner] = classOf(states[0].html, 'p');
  assert.notEqual(outer, inner);
});

test('CSS Modules: a rule for a class another component of the file reads is not reported unmatched', () => {
  const source = `import styles from './Card.module.css';
export function CardHeader() { return <h2 className={styles.header}>t</h2>; }
export default function Card() { return <div className={styles.card} />; }`;
  const css = '.card { display: grid; }\n.header { font-size: 20px; }\n.unused { color: red; }\n';
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true, file: 'Card.jsx', resolveModule: modules({'./Card.module.css': css})});
  const unmatched = report.selectors.warnings.filter(w => w.code === 'W_CSS_SELECTOR_UNMATCHED').map(w => w.line);
  assert.deepEqual(unmatched, [3]);
});

test('CSS Modules: lint says every class the module does not define', async () => {
  const {lint} = await import('veriss-adapter-core');
  const source = `import styles from './B.module.css';
export default function B() {
  return <div className={styles.bxo}>
    <p className={styles.ttle} />
  </div>;
}`;
  const result = analyzeReact(source, {pageCSS, viewport, file: 'B.jsx', resolveModule: modules({'./B.module.css': '.box { display: block; }\n.title { margin: 0; }\n'})});
  const errors = lint(result, {file: 'B.jsx', source}).filter(m => m.code === 'E_CSS_MODULE_CLASS');
  assert.deepEqual(errors.map(e => e.line), [3, 4]);
});

test('CSS Modules: the named import that binds a class is no read of it elsewhere', () => {
  const source = `import { card, unused } from './Card.module.css';\nexport default function Card() { return <div className={card} />; }`;
  const report = analyzeReact(source, {pageCSS, viewport, selectors: true, file: 'Card.jsx', resolveModule: modules({'./Card.module.css': '.card { display: grid; }\n.unused { color: red; }\n'})});
  assert.deepEqual(report.selectors.warnings.filter(w => w.code === 'W_CSS_SELECTOR_UNMATCHED').map(w => w.line), [2]);
});
