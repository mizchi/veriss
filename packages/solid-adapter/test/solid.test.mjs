import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expandSolid, analyzeSolid} from '../src/index.mjs';
import {lint} from 'veriss-adapter-core';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const pageCSS = 'body { margin: 0; }';
const viewport = {min: 320, max: 1280};
// A state's choices as the props that render it: a condition on props.x is x; a list's item count is that many items.
const propsOf = choices => Object.fromEntries(Object.entries(choices).map(([k, v]) => k.startsWith('#for ') ? [k.slice(5).replace(/^props\./, ''), Array.from({length: v}, () => '…')] : [k, v]));
// The markup without what is not DOM (boundary comments, text-node separators), classes as a sorted set and style
// declarations normalized: Solid writes `a:b;c:d`, the adapter `a: b; c: d`.
const shape = html => html.replace(/<!--[^>]*-->/g, '').replace(/ class="([^"]*)"/g, (m, c) => ` class="${c.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
  .replace(/ style="([^"]*)"/g, (m, s) => ` style="${s.split(';').map(d => d.replace(/\s+/g, '')).filter(Boolean).join(';')}"`).replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim()
  // attributes in any order (their order is not the layout's)
  .replace(/<([a-z][\w-]*)((?:\s[^\s=>]+(?:="[^"]*")?)*)>/g, (m, tag, attrs) => `<${tag}${(attrs.match(/\s[^\s=>]+(?:="[^"]*")?/g) ?? []).sort().join('')}>`);

test('every state of a Solid component has the markup Solid renders for those props', async () => {
  const {renderSolid} = await import('./ssr.mjs');
  const source = fixture('Panel.tsx');
  const {states, unknowns} = expandSolid(source);
  assert.deepEqual(unknowns, []);
  // open × (0, 1, 2 items when open) × (busy, failed, neither): every branch is a state
  assert.ok(states.length >= 12, String(states.length));
  for (const s of states) {
    const {html} = await renderSolid(source, propsOf(s.choices));
    assert.equal(shape(s.html), shape(html), JSON.stringify(s.choices));
  }
});

test('control flow is Solid\'s only when imported from solid-js: a local Show is a child component', () => {
  const {unknowns} = expandSolid(`const Show = (p) => p.children;\nexport default function C(props) { return <div><Show when={props.a}><p>x</p></Show></div>; }`);
  assert.ok(unknowns.some(u => /COMPONENT/.test(u.code) && /<Show>/.test(u.message)), JSON.stringify(unknowns));
});

test('Dynamic, Portal and innerHTML are not modeled: Unknown', () => {
  const {unknowns} = expandSolid(`import { Dynamic, Portal } from 'solid-js/web';\nexport default function C(props) { return <div><Dynamic component={props.as} /><Portal><p>x</p></Portal><div innerHTML={props.html} /></div>; }`);
  for (const re of [/Dynamic/, /Portal/, /innerHTML/]) assert.ok(unknowns.some(u => re.test(u.message)), `${re}: ${JSON.stringify(unknowns)}`);
});

// The declarations of the plain class rules (no pseudo-class, no at-rule) that the first <tag> of the markup has.
const applied = (html, css, tag) => {
  const classes = (new RegExp(`<${tag}[^>]* class="([^"]*)"`).exec(html)?.[1] ?? '').split(/\s+/).filter(Boolean);
  const flat = css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '').replace(/\s+/g, '');
  return new Set([...flat.matchAll(/\.([\w-]+)\{([^}]*)\}/g)].filter(m => classes.includes(m[1])).flatMap(m => m[2].split(';').filter(Boolean)));
};

test('solid-styled-components: each state\'s structure and declarations are what its runtime renders', async () => {
  const {renderSolid} = await import('./ssr.mjs');
  const source = fixture('Styled.tsx');
  const {states, css, unknowns} = expandSolid(source);
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2);
  for (const s of states) {
    const real = await renderSolid(source, propsOf(s.choices));
    // solid-styled-components writes every prop on the element (wide="true"); the adapter leaves out what is not HTML
    const strip = html => shape(html).replace(/ class="[^"]*"/g, '').replace(/ wide="[^"]*"/g, '');
    assert.equal(strip(s.html), strip(real.html), JSON.stringify(s.choices));
    // the declarations that apply to the button in this state are the runtime's (class names differ, so each side's
    // own classes on its button pick its own rules)
    assert.deepEqual(applied(s.html, css, 'button'), applied(real.html, real.css, 'button'), JSON.stringify(s.choices));
    assert.ok(applied(s.html, css, 'button').has(`width:${s.choices.wide ? '600px' : '100px'}`), JSON.stringify(s.choices));
  }
});

test('lint: a styled element too wide for its column is an error at its line', () => {
  const source = fixture('Styled.tsx');
  const result = analyzeSolid(source, {pageCSS, viewport, assumeText: true, sourceLines: true});
  const out = lint(result, {file: 'Styled.tsx', source});
  const errors = out.filter(f => f.severity === 'error');
  assert.ok(errors.some(f => f.line === 21), JSON.stringify(errors));
  assert.ok(!out.some(f => /^W_REACT_/.test(f.code)), 'no React-only warnings');
});

test('solid-styled-components: what its runtime does differently from styled-components is Unknown, not guessed', () => {
  const base = expandSolid(`import { styled } from 'solid-styled-components';\nconst A = styled('div')\`height: 10px;\`;\nconst B = styled(A)\`height: 20px;\`;\nexport default function C() { return <B />; }`);
  assert.ok(base.unknowns.some(u => /^U_STYLED/.test(u.code)), JSON.stringify(base.unknowns));
  const ref = expandSolid(`import { styled } from 'solid-styled-components';\nconst A = styled('span')\`height: 10px;\`;\nconst B = styled('div')\`\${A} { color: red; }\`;\nexport default function C() { return <B><A /></B>; }`);
  assert.ok(ref.unknowns.some(u => /^U_STYLED/.test(u.code)), JSON.stringify(ref.unknowns));
});

// A css`` written in the JSX: a class per value of its interpolations, as goober inserts one per CSS text.
// The declarations of class rules, each with its rule's condition ("" or ":hover"), of the classes `keep` accepts.
const ruleDeclarations = (css, keep = () => true) => new Set([...css.replace(/\s+/g, '').matchAll(/\.([\w-]+)(:hover)?\{([^}]*)\}/g)].filter(m => keep(m[1]))
  .flatMap(m => m[3].split(';').filter(Boolean).map(d => `${m[2] ?? ''} ${d}`)));

test('css`` inline in the JSX: each state carries the declarations its runtime inserts for those props', async () => {
  const {renderSolid} = await import('./ssr.mjs');
  const source = fixture('Inline.tsx');
  const {states, css, unknowns} = expandSolid(source);
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 4);
  for (const s of states) {
    const real = await renderSolid(source, propsOf(s.choices));
    assert.equal(shape(s.html).replace(/ class="[^"]*"/g, ''), shape(real.html).replace(/ class="[^"]*"/g, ''), JSON.stringify(s.choices));
    // the rules of the classes this state uses are the runtime's (declarations compared as sets)
    const used = [...s.html.matchAll(/ class="([^"]*)"/g)].flatMap(m => m[1].split(/\s+/));
    assert.deepEqual(ruleDeclarations(css, c => used.includes(c)), ruleDeclarations(real.css), JSON.stringify(s.choices));
  }
});

test('lint: an inline css`` too wide for its column is an error at its line', () => {
  const source = fixture('Inline.tsx');
  const out = lint(analyzeSolid(source, {pageCSS, viewport, assumeText: true, sourceLines: true}), {file: 'Inline.tsx', source});
  assert.ok(out.some(f => f.severity === 'error' && f.line === 8 && /wide=true/.test(JSON.stringify(f.states))), JSON.stringify(out.filter(f => f.severity !== 'info')));
});

test('an inline css`` interpolating what is not known statically is Unknown', () => {
  const {unknowns} = expandSolid(`import { css } from 'solid-styled-components';\nexport default function C(props) { return <div class={css\`width: \${props.w}px;\`}>x</div>; }`);
  assert.ok(unknowns.some(u => /props\.w/.test(u.message)), JSON.stringify(unknowns));
});

test('vanilla-extract classes in a Solid component: the full tool is too wide in its <Show> branch', async () => {
  const {fileURLToPath} = await import('node:url');
  const {nodeModuleResolver} = await import('veriss-react/resolve-node');
  const file = fileURLToPath(new URL('../fixtures/vanilla/Toolbar.tsx', import.meta.url)), source = readFileSync(file, 'utf8');
  const result = analyzeSolid(source, {file, resolveModule: nodeModuleResolver(), pageCSS, viewport, assumeText: true, sourceLines: true});
  assert.deepEqual(result.unknowns, []);
  const errors = lint(result, {file: 'Toolbar.tsx', source}).filter(f => f.severity === 'error');
  assert.ok(errors.length && errors.every(f => f.line === 8 && /full=true/.test(f.states)), JSON.stringify(errors));
});

// Review of #206 (CodeRabbit): each case against what Solid renders.
const matchesSolid = async (source, label) => {
  const {renderSolid} = await import('./ssr.mjs');
  const {states, unknowns} = expandSolid(source);
  for (const s of states) assert.equal(shape(s.html), shape((await renderSolid(source, propsOf(s.choices))).html), `${label} ${JSON.stringify(s.choices)}`);
  return {states, unknowns};
};

test('bool: attributes are present or absent by truthiness, never written as "false"', async () => {
  const {states} = await matchesSolid(`export default function C(props) { return <p bool:data-a={false} bool:data-b={true} bool:data-c={props.on} />; }`, 'bool:');
  assert.equal(states.length, 2);
});

test('classList values known statically are judged by JavaScript truthiness', async () => {
  const {states} = await matchesSolid(`export default function C() { return <i classList={{ z: 0, e: '', n: null, s: 'yes', o: 1 }} />; }`, 'classList');
  assert.equal(states.length, 1);
});

test('a classList with no value is Unknown, not a crash', () => {
  const {unknowns} = expandSolid(`export default function C() { return <i classList />; }`);
  assert.ok(unknowns.some(u => /classList/.test(u.message)), JSON.stringify(unknowns));
});

test('a classList of many conditions stops at maxStates, said so', () => {
  const conds = Array.from({length: 10}, (_, i) => `c${i}: props.c${i}`).join(', ');
  const {states, unknowns} = expandSolid(`export default function C(props) { return <i classList={{ ${conds} }} />; }`, {maxStates: 16});
  assert.ok(states.length <= 16, String(states.length));
  assert.ok(unknowns.some(u => /STATES/.test(u.code)), JSON.stringify(unknowns));
});

test('a function child with more than a single return is Unknown, not one branch of it', () => {
  const {unknowns} = expandSolid(`import { Show } from 'solid-js';\nexport default function C(props) { return <Show when={props.v}>{(v) => { if (props.wide) return <b />; return <i />; }}</Show>; }`);
  assert.ok(unknowns.some(u => /function child/.test(u.message)), JSON.stringify(unknowns));
});

test('a when known statically keeps only the branch that renders', async () => {
  const {states} = await matchesSolid(`import { Show, Switch, Match } from 'solid-js';\nexport default function C() { return <div><Show when={false} fallback={<b>fb</b>}><b>never</b></Show><Switch fallback={<s />}><Match when={0}><u /></Match><Match when={true}><i /></Match></Switch></div>; }`, 'when');
  assert.equal(states.length, 1);
});

test('a Match takes a function child as Show does', async () => {
  const {unknowns} = await matchesSolid(`import { Switch, Match } from 'solid-js';\nexport default function C(props) { return <Switch><Match when={props.on}>{(v) => <u>m</u>}</Match></Switch>; }`, 'Match');
  assert.deepEqual(unknowns, []);
});

test('a classList key computed from a css`` class or a constant names that class, as Solid renders it', async () => {
  const source = `import { css } from 'solid-styled-components';\nconst tag = css\`display: block;\`;\nconst pinned = css\`width: 480px;\`;\nconst K = 'k';\nexport default function C(props) { return <span class={tag} classList={{ [pinned]: props.pinned, [K]: true }}>x</span>; }`;
  const {renderSolid} = await import('./ssr.mjs');
  const {states, css, unknowns} = expandSolid(source);
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2);
  for (const st of states) {
    // the generated class names differ (goober's go…, the adapter's lx-…): the constant class and the declarations
    // that apply to the span are compared
    const real = await renderSolid(source, propsOf(st.choices));
    assert.equal(/\bk\b/.test(st.html), /\bk\b/.test(real.html), JSON.stringify(st.choices));
    assert.deepEqual(applied(st.html, css, 'span'), applied(real.html, real.css, 'span'), JSON.stringify(st.choices));
  }
});

test('a classList key computed from what is not known statically is Unknown', () => {
  const {unknowns} = expandSolid(`export default function C(props) { return <i classList={{ [props.name]: true }} />; }`);
  assert.ok(unknowns.some(u => /classList/.test(u.message)), JSON.stringify(unknowns));
});

// Review of #206, second round.
test('a class named by more than one classList key is Unknown (Solid\'s SSR and DOM output need not agree on it)', () => {
  for (const list of [`{ [A]: true, [B]: false }`, `{ 'a b': true, a: false }`]) {
    const {unknowns} = expandSolid(`const A = 'wide', B = 'wide';\nexport default function C() { return <i classList={${list}} />; }`);
    assert.ok(unknowns.some(u => /classList/.test(u.message)), list + ' ' + JSON.stringify(unknowns));
  }
  const {states, unknowns} = expandSolid(`export default function C(props) { return <i classList={{ a: props.a, b: props.b }} />; }`);
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 4);
});

test('a computed classList key named by a binding inside the component is Unknown, not the module binding it shadows', () => {
  const {unknowns} = expandSolid(`const K = 'wide';\nexport default function C() { const K = 'narrow'; return <i classList={{ [K]: true }} />; }`);
  assert.ok(unknowns.some(u => /classList/.test(u.message)), JSON.stringify(unknowns));
  // the name of a function expression is bound inside it: a named function child
  const named = expandSolid(`import { Show } from 'solid-js';\nconst K = 'wide';\nexport default function C(props) { return <Show when={props.v}>{function K() { return <i classList={{ [K]: true }} />; }}</Show>; }`);
  assert.ok(named.unknowns.some(u => /classList/.test(u.message)) && !named.states.some(st => /wide/.test(st.html)), JSON.stringify(named));
});

test('a function child whose const bindings its JSX reads is Unknown; one that does not read them is expanded', async () => {
  const reads = expandSolid(`import { Show } from 'solid-js';\nexport default function C(props) { return <Show when={props.v}>{() => { const on = props.a; return <i classList={{ x: on }} />; }}</Show>; }`);
  assert.ok(reads.unknowns.some(u => /function child/.test(u.message)), JSON.stringify(reads.unknowns));
  const {unknowns} = await matchesSolid(`import { Show } from 'solid-js';\nexport default function C(props) { return <Show when={props.v}>{() => { const unused = 1; return <i />; }}</Show>; }`, 'unused const');
  assert.deepEqual(unknowns, []);
});

// Review of #206, third round (inline css``).
test('an inline css`` whose tag or interpolation is a name the component binds itself is not the module\'s', () => {
  const tag = expandSolid(`import { css } from 'solid-styled-components';\nexport default function C() { const css = () => 'plain'; return <div class={css\`width: 100px;\`} />; }`);
  assert.ok(!/100px/.test(tag.css), JSON.stringify(tag));
  const width = expandSolid(`import { css } from 'solid-styled-components';\nconst WIDTH = '100px';\nexport default function C() { const WIDTH = '600px'; return <div class={css\`width: \${WIDTH};\`} />; }`);
  assert.ok(!/100px/.test(width.css), JSON.stringify(width));
  const branch = expandSolid(`import { css } from 'solid-styled-components';\nconst W = '100px';\nexport default function C(props) { const W = '600px'; return <div class={css\`width: \${props.on ? W : '1px'};\`} />; }`);
  assert.ok(!/100px/.test(branch.css), JSON.stringify(branch));
});

test('an inline css`` with more interpolated combinations than maxStates stops there, said so', () => {
  const parts = Array.from({length: 7}, (_, i) => `--v${i}: \${props.a${i} ? 'x' : 'y'};`).join(' ');
  const {states, unknowns} = expandSolid(`import { css } from 'solid-styled-components';\nexport default function C(props) { return <div class={css\`${parts}\`} />; }`, {maxStates: 64});
  assert.ok(states.length <= 64, String(states.length));
  assert.ok(unknowns.some(u => /STATES/.test(u.code)), JSON.stringify(unknowns));
});

test('a solid-styled-components component interpolated through another module\'s constant is still not a selector', () => {
  const files = {'/p/Other.tsx': `import { styled } from 'solid-styled-components';\nexport const Other = styled('span')\`height: 10px;\`;`,
    '/p/sel.ts': `import { Other } from './Other';\nexport const selector = Other;`};
  const resolveModule = (spec, from) => { const f = new URL(`${spec}${spec.endsWith('.ts') ? '' : spec === './sel' ? '.ts' : '.tsx'}`, `file://${from}`).pathname; return files[f] ? {file: f, source: files[f]} : null; };
  const {unknowns} = expandSolid(`import { styled } from 'solid-styled-components';\nimport { selector } from './sel';\nconst B = styled('div')\`\${selector} { color: red; }\`;\nexport default function C() { return <B />; }`, {file: '/p/C.tsx', resolveModule});
  assert.ok(unknowns.some(u => /^U_STYLED/.test(u.code)), JSON.stringify(unknowns));
});

test('an inline css`` interpolation of a component binding the analysis does not hold (var) is Unknown, not the module constant', () => {
  for (const use of ['${WIDTH}', "${props.on ? WIDTH : '1px'}"]) {
    const r = expandSolid(`import { css } from 'solid-styled-components';\nconst WIDTH = '100px';\nexport default function C(props) { var WIDTH = '600px'; return <div class={css\`width: ${use};\`} />; }`);
    assert.ok(!/100px/.test(r.css) && r.unknowns.length, use + JSON.stringify(r));
  }
});

test('one inline css`` interpolation of many conditions stops at maxStates while it is evaluated, said so', () => {
  const sum = Array.from({length: 20}, (_, i) => `(props.a${i} ? 'x' : 'y')`).join(' + ');
  const started = Date.now();
  const {states, unknowns} = expandSolid(`import { css } from 'solid-styled-components';\nexport default function C(props) { return <div class={css\`--v: \${${sum}};\`} />; }`, {maxStates: 64});
  assert.ok(states.length <= 64, String(states.length));
  assert.ok(unknowns.some(u => /STATES/.test(u.code)), JSON.stringify(unknowns));
  assert.ok(Date.now() - started < 5000, `${Date.now() - started}ms`);
});

test('CSS Modules in a Solid component: class={styles.x} is the module\'s class, classList keys too', () => {
  const css = {'./Card.module.css': '.card { display: grid; }\n.open { gap: 8px; }\n'};
  const {states, unknowns} = expandSolid(`import styles from './Card.module.css';\nexport default function C(props) { return <div class={styles.card} classList={{ [styles.open]: props.open }} />; }`,
    {file: 'Card.jsx', resolveModule: s => css[s] ? {file: s.slice(2), source: css[s]} : null});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => s.html).sort(), ['<div class="cm-Card-card cm-Card-open"></div>', '<div class="cm-Card-card"></div>']);
});
