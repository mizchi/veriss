// ADR-0032: with a store (veriss-adapter-core's createSourceStore), the modules of the graph are its inputs and each
// child's summary is made once for its component, options and children's summaries, across the files checked and
// across refreshes. A result read through the store is the result of the same check without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSourceStore } from 'veriss-adapter-core';
import { analyzeReact } from '../src/index.mjs';
import { nodeModuleResolver } from '../src/resolve-node.mjs';

// App renders Mid and Other; Mid renders Leaf.
const files = {
  'Leaf.jsx': 'export function Leaf() {\n  return <div className="leaf" style={{width: 100}}>x</div>;\n}\n',
  'Mid.jsx': "import { Leaf } from './Leaf';\nexport function Mid() {\n  return <section className=\"mid\"><Leaf /></section>;\n}\n",
  'Other.jsx': 'export function Other() {\n  return <p className="other" style={{margin: 0}}>y</p>;\n}\n',
  'App.jsx': "import { Mid } from './Mid';\nimport { Other } from './Other';\nexport default function App() {\n  return <main className=\"app\"><Mid /><Other /></main>;\n}\n",
};
const setup = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'veriss-react-incremental-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
};
const options = { pageCSS: '*{box-sizing:border-box;margin:0}', viewport: { min: 320, max: 1280 }, assumeText: true };
const names = { 'App.jsx': 'default', 'Mid.jsx': 'Mid', 'Leaf.jsx': 'Leaf' };
// resolve: the resolveModule given (none: undefined), by default nodeModuleResolver reading through the store.
const check = (dir, name, store, resolve = nodeModuleResolver(store ? { store } : {})) => {
  const file = path.join(dir, name);
  return analyzeReact(readFileSync(file, 'utf8'), { ...options, file, component: names[name], ...(resolve ? { resolveModule: resolve } : {}), ...(store ? { store } : {}) });
};
const outcome = result => JSON.stringify({ status: result.status, findings: result.findings, unknowns: result.unknowns, states: result.states?.length });
const summaries = store => store.inc.stats().get('summary') ?? 0;

test('one store makes each component summary once across the files checked, with the results of checks without one', () => {
  const dir = setup(), store = createSourceStore();
  for (const name of ['App.jsx', 'Mid.jsx', 'Leaf.jsx']) assert.equal(outcome(check(dir, name, store)), outcome(check(dir, name)), name);
  assert.equal(summaries(store), 3);
});

test('after a module changes, only its summary and those of the components that render it are made again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.jsx', store);
  assert.equal(summaries(store), 3);
  writeFileSync(path.join(dir, 'Leaf.jsx'), files['Leaf.jsx'].replace('width: 100', 'width: 2000'));
  store.refresh();
  const fresh = check(dir, 'App.jsx');
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(fresh));
  // Leaf and Mid again; Other as it was.
  assert.equal(summaries(store), 5);
});

test('a refresh with nothing changed makes nothing again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.jsx', store);
  store.refresh();
  check(dir, 'App.jsx', store);
  assert.equal(summaries(store), 3);
});

// './Leaf' resolves to Leaf.ts before Leaf.jsx: a file created where the resolver looks first is a change.
test('a module created where an import resolves first is read after a refresh', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.jsx', store);
  writeFileSync(path.join(dir, 'Leaf.ts'), 'export function Leaf() {\n  return <div className="leaf" style={{width: 2000}}>x</div>;\n}\n');
  store.refresh();
  const fresh = check(dir, 'App.jsx');
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(fresh));
});

test('after a stylesheet the graph imports changes, the summaries made with it are made again', () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'other.css'), '.other { padding: 0; }');
  writeFileSync(path.join(dir, 'Other.jsx'), "import './other.css';\n" + files['Other.jsx']);
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(check(dir, 'App.jsx')));
  writeFileSync(path.join(dir, 'other.css'), '.other { padding: 0 900px; }');
  store.refresh();
  const fresh = check(dir, 'App.jsx');
  assert.notEqual(fresh.status, 'verified');
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(fresh));
});

// Leaf's width from a CSS module it imports: read while its summary is made.
const leafModule = "import styles from './leaf.module.css';\nexport function Leaf() {\n  return <div className={styles.leaf}>x</div>;\n}\n";
const edited = (dir, store, resolve) => {
  writeFileSync(path.join(dir, 'Leaf.jsx'), leafModule);
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 100px; }');
  assert.equal(outcome(check(dir, 'App.jsx', store, resolve)), outcome(check(dir, 'App.jsx', undefined, resolve)));
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 2000px; }');
  store.refresh();
  const fresh = check(dir, 'App.jsx', undefined, resolve);
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store, resolve)), outcome(fresh));
};

test('with a resolveModule that reads the file system itself, a module it resolves is read through the store', () => {
  edited(setup(), createSourceStore(), nodeModuleResolver());
});

// (Without resolveModule only a child of the same module is summarized; its CSS module is read next to the file.)
test('without resolveModule, a CSS module next to the file is read through the store', () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'App.jsx'), "import styles from './leaf.module.css';\nfunction Leaf() {\n  return <div className={styles.leaf}>x</div>;\n}\nexport default function App() {\n  return <main className=\"app\"><Leaf /></main>;\n}\n");
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 100px; }');
  assert.equal(outcome(check(dir, 'App.jsx', store, null)), outcome(check(dir, 'App.jsx', undefined, null)));
  assert.equal(summaries(store), 1);
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 2000px; }');
  store.refresh();
  const fresh = check(dir, 'App.jsx', undefined, null);
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store, null)), outcome(fresh));
});

test('a CSS module created after a check is read after a refresh', () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'Leaf.jsx'), leafModule);
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(check(dir, 'App.jsx')));
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 2000px; }');
  store.refresh();
  const fresh = check(dir, 'App.jsx');
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store)), outcome(fresh));
});

// The options analyzeReact takes apart from the layout's (maxStates, eachCounts, jsx, theme…) change a summary: a check
// with other ones does not take the summary made with the first.
for (const more of [{ maxStates: 1 }, { eachCounts: [0] }, { jsx: 'solid' }]) test(`a check with ${JSON.stringify(more)} does not take the summary made without it`, () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'Leaf.jsx'), 'export function Leaf(props) {\n  return <ul>{props.items.map(i => <li style={{width: 2000}}>{i}</li>)}</ul>;\n}\n');
  const file = path.join(dir, 'App.jsx'), source = readFileSync(file, 'utf8');
  const run = (more, s) => analyzeReact(source, { ...options, file, resolveModule: nodeModuleResolver(s ? { store: s } : {}), ...(s ? { store: s } : {}), ...more });
  assert.equal(outcome(run({}, store)), outcome(run({})));
  const fresh = run(more);
  assert.notEqual(outcome(fresh), outcome(run({})));
  assert.equal(outcome(run(more, store)), outcome(fresh));
});

// ADR-0032: a child's summary is made from its component's part of the module (reactSlice), the rest blanked. Card and
// Badge share Kit.jsx; Page renders both.
const kit = (card = 100, badge = 'red', cardRenders = '') => `export function Card() {\n  return <div className="card" style={{width: ${card}}}>x${cardRenders}</div>;\n}\nexport function Badge() {\n  return <span className="badge" style={{color: '${badge}'}}>y</span>;\n}\n`;
const kitSetup = (text = kit()) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'veriss-react-kit-'));
  writeFileSync(path.join(dir, 'Kit.jsx'), text);
  writeFileSync(path.join(dir, 'Page.jsx'), "import { Card, Badge } from './Kit';\nexport default function Page() {\n  return <main className=\"page\"><Card /><Badge /></main>;\n}\n");
  return dir;
};
const page = (dir, store) => { const file = path.join(dir, 'Page.jsx'); return analyzeReact(readFileSync(file, 'utf8'), { ...options, file, resolveModule: nodeModuleResolver(store ? { store } : {}), ...(store ? { store } : {}) }); };

test('after a component of a module changes, the summary of another it does not render is not made again', () => {
  const dir = kitSetup(), store = createSourceStore();
  page(dir, store);
  assert.equal(summaries(store), 2);
  writeFileSync(path.join(dir, 'Kit.jsx'), kit(2000));
  store.refresh();
  const fresh = page(dir);
  assert.ok(fresh.findings.some(f => f.code === 'E_LAYOUT_CHILD_HOST'));
  assert.equal(outcome(page(dir, store)), outcome(fresh));
  // Card again; Badge as it was.
  assert.equal(summaries(store), 3);
});

test('a component that renders another of its module is made again after that one changes', () => {
  const dir = kitSetup(kit(100, 'red', '<Badge />')), store = createSourceStore();
  page(dir, store);
  assert.equal(summaries(store), 2);
  writeFileSync(path.join(dir, 'Kit.jsx'), kit(100, 'blue', '<Badge />'));
  store.refresh();
  assert.equal(outcome(page(dir, store)), outcome(page(dir)));
  assert.equal(summaries(store), 4);
});

// A summary is made with the modules its component's imports resolved to: a check whose resolveModule answers them
// otherwise does not take it, one that answers the same does (a resolver is often made anew for each check).
const aliased = (dir, module) => { const base = nodeModuleResolver(); return (spec, from) => base(spec === './leaf.module.css' ? module : spec, from); };
const aliasSetup = () => {
  const dir = setup();
  writeFileSync(path.join(dir, 'Leaf.jsx'), leafModule);
  writeFileSync(path.join(dir, 'a.module.css'), '.leaf { width: 100px; }');
  writeFileSync(path.join(dir, 'b.module.css'), '.leaf { width: 2000px; }');
  return dir;
};

test('a check with another resolveModule does not take the summary of what the first one resolved', () => {
  const dir = aliasSetup(), store = createSourceStore();
  const run = (module, s) => check(dir, 'App.jsx', s, aliased(dir, module));
  assert.equal(run('./b.module.css').status, 'violated');
  for (const module of ['./a.module.css', './b.module.css', './a.module.css']) assert.equal(outcome(run(module, store)), outcome(run(module)), module);
  // Leaf and Mid for each; Other, whose imports resolve alike, once; the first ones are still there for the third check.
  assert.equal(summaries(store), 5);
});

test('after the module one resolver reads changes, each check still has its own', () => {
  const dir = aliasSetup(), store = createSourceStore();
  const run = (module, s) => check(dir, 'App.jsx', s, aliased(dir, module));
  for (const module of ['./a.module.css', './b.module.css']) run(module, store);
  writeFileSync(path.join(dir, 'a.module.css'), '.leaf { width: 3000px; }');
  writeFileSync(path.join(dir, 'b.module.css'), '.leaf { width: 100px; }');
  store.refresh();
  for (const module of ['./b.module.css', './a.module.css']) assert.equal(outcome(run(module, store)), outcome(run(module)), module);
});

test('a resolver whose modules are not files: their text is part of what it answers', () => {
  const dir = aliasSetup(), store = createSourceStore(), base = nodeModuleResolver();
  const virtual = width => (spec, from) => spec === './leaf.module.css' ? { file: '/virtual/leaf.module.css', source: `.leaf { width: ${width}px; }` } : base(spec, from);
  for (const width of [100, 2000]) assert.equal(outcome(check(dir, 'App.jsx', store, virtual(width))), outcome(check(dir, 'App.jsx', undefined, virtual(width))), `${width}`);
});

test('a module created where a resolver that reads the file system itself looks first is read after a refresh', () => {
  const dir = setup(), store = createSourceStore(), first = () => { const base = nodeModuleResolver(); return (spec, from) => (spec === './leaf.module.css' ? base('./first.module.css', from) : null) ?? base(spec, from); };
  writeFileSync(path.join(dir, 'Leaf.jsx'), leafModule);
  writeFileSync(path.join(dir, 'leaf.module.css'), '.leaf { width: 100px; }');
  check(dir, 'App.jsx', store, first());
  writeFileSync(path.join(dir, 'first.module.css'), '.leaf { width: 2000px; }');
  store.refresh();
  const fresh = check(dir, 'App.jsx', undefined, first());
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store, first())), outcome(fresh));
});

// Without resolveModule: what a CSS module composes from is read as without a store, whatever its name.
test('a CSS module that composes from a plain stylesheet is read through the store', () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'App.jsx'), "import s from './card.module.css';\nexport default function App() {\n  return <main><div className={s.card} /></main>;\n}\n");
  writeFileSync(path.join(dir, 'card.module.css'), '.card { composes: base from "./base.css" }');
  writeFileSync(path.join(dir, 'base.css'), '.base { width: 2000px }');
  const fresh = check(dir, 'App.jsx', undefined, null);
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.jsx', store, null)), outcome(fresh));
});

// An editor's modules: the resolver has their text, no file does.
test('modules that exist only in what the resolver answers are checked as without a store, and again after an edit', () => {
  const store = createSourceStore();
  const run = (width, s) => {
    const mods = { './Mid': { file: '/v/Mid.jsx', source: "import { Leaf } from './Leaf';\nexport function Mid() { return <section><Leaf /></section>; }" }, './Leaf': { file: '/v/Leaf.jsx', source: `export function Leaf() { return <div style={{width: ${width}}}>x</div>; }` } };
    return analyzeReact("import { Mid } from './Mid';\nexport default function App() { return <main><Mid /></main>; }", { ...options, file: '/v/App.jsx', component: 'default', resolveModule: spec => mods[spec] ?? null, ...(s ? { store: s } : {}) });
  };
  assert.equal(run(2000).status, 'violated');
  for (const width of [100, 2000, 100]) assert.equal(outcome(run(width, store)), outcome(run(width)), `${width}`);
  // Leaf and Mid at each width, once.
  assert.equal(summaries(store), 4);
});

const unixOnly = process.platform === 'win32' ? 'no FIFO or mode bits' : false;
test('an import candidate that is not a regular file is passed over, not waited for', { skip: unixOnly }, () => {
  const dir = setup();
  execFileSync('mkfifo', [path.join(dir, 'Leaf.ts')]);
  // (In a process of its own: reading the FIFO would not return.)
  const script = `import {createSourceStore} from 'veriss-adapter-core'; import {nodeModuleResolver} from ${JSON.stringify(new URL('../src/resolve-node.mjs', import.meta.url).href)};
    console.log(nodeModuleResolver({store: createSourceStore()})('./Leaf', ${JSON.stringify(path.join(dir, 'Mid.jsx'))}).file);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('..', import.meta.url), timeout: 10_000, encoding: 'utf8' });
  assert.equal(out.trim(), path.join(dir, 'Leaf.jsx'));
});

test('a module an import selects that cannot be read is an error, not the next candidate, until it can', { skip: unixOnly || (process.getuid?.() === 0 && 'root reads every file') }, () => {
  const dir = setup(), store = createSourceStore(), first = path.join(dir, 'Leaf.ts');
  writeFileSync(first, files['Leaf.jsx'].replace('width: 100', 'width: 2000').replace('<div className="leaf" style={{width: 2000}}>x</div>', 'null'));
  chmodSync(first, 0);
  const attempt = s => { try { return outcome(check(dir, 'App.jsx', s)); } catch (error) { return error.code; } };
  assert.equal(attempt(), 'EACCES');
  assert.equal(attempt(store), 'EACCES');
  chmodSync(first, 0o644);
  store.refresh();
  assert.equal(attempt(store), attempt());
});
