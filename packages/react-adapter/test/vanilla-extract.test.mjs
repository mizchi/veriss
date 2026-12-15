// vanilla-extract: the .css.ts modules a component imports, read statically; their CSS made by vanilla-extract's own
// transformCss. Checked against what its esbuild plugin compiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {vanillaExtractPlugin} from '@vanilla-extract/esbuild-plugin';
import {expandReact, analyzeReact} from '../src/index.mjs';
import {nodeModuleResolver} from '../src/resolve-node.mjs';
import {lint} from 'veriss-adapter-core';

const dir = fileURLToPath(new URL('../fixtures/vanilla/', import.meta.url));
const file = `${dir}Card.tsx`, source = readFileSync(file, 'utf8');
const resolveModule = nodeModuleResolver();

// The real thing: the plugin's CSS, and the class string of each export (of every .css.ts module bundled).
async function compiled() {
  const out = await build({stdin: {contents: `export * from './Card.css'; export * as tokens from './tokens.css';`, resolveDir: dir, loader: 'ts'}, bundle: true, write: false, format: 'esm', outdir: '/ve-out',
    plugins: [vanillaExtractPlugin({identifiers: 'debug'})], logLevel: 'silent'});
  const css = out.outputFiles.find(f => f.path.endsWith('.css')).text;
  const js = out.outputFiles.find(f => f.path.endsWith('.js')).text;
  const mod = await import(`data:text/javascript,${encodeURIComponent(js)}`);
  return {css, mod};
}
// CSS compared as text with each class renamed to a name both sides share (its export path), whitespace and comments out
const normalize = (css, names) => {
  let out = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // (the placeholder has no CSS punctuation, which the whitespace normalization below would read: `{name} :x` lost its space)
  for (const [cls, name] of [...names].sort((a, b) => b[0].length - a[0].length)) out = out.split(cls).join(`@${name}@`);
  // (no space dropped before a colon: `.a :focus-visible` is a descendant, `.a:focus-visible` is not)
  return out.replace(/\s+/g, ' ').replace(/ ?([{};>,]) ?/g, '$1').replace(/: /g, ':').trim();
};
// [first class of each exported class string, its export path]
const classNames = (exports, prefix = '') => Object.entries(exports ?? {}).flatMap(([k, v]) => typeof v === 'string'
  ? (/^[\w-]+(?: [\w-]+)*$/.test(v) ? [[v.split(' ')[0], prefix + k]] : [])
  : v && typeof v === 'object' && !Array.isArray(v) ? classNames(v, `${prefix}${k}.`) : []);

test('vanilla-extract: the CSS of the imported .css.ts modules is what its compiler makes, but for what is not known', async () => {
  const real = await compiled();
  const {css, unknowns, vanilla} = expandReact(source, {file, resolveModule});
  const {tokens, ...card} = real.mod;
  const realNames = new Map([...classNames(card), ...classNames(tokens, 'tokens.')]);
  const ours = new Map([...vanilla].flatMap(([mod, exports]) => classNames(exports, mod.endsWith('tokens.css.ts') ? 'tokens.' : '')));
  // vars.color.brand (createTheme) is not read: that declaration is left out, and said so; so is the theme's class
  assert.ok(unknowns.some(u => /vars\.color\.brand/.test(u.message)), JSON.stringify(unknowns));
  assert.ok(unknowns.some(u => /createTheme/.test(u.message)), JSON.stringify(unknowns));
  const expected = normalize(real.css, realNames).replace(/color:var\(--[\w-]+\);/, '').replace(/:root,?\{[^}]*\}|\.@themeClass@\{[^}]*\}|\.Card_themeClass__\w+\{[^}]*\}/, '');
  assert.equal(normalize(css, ours), expected);
});

test('vanilla-extract: a class of a styleVariants map picked by a literal-union prop is a state per value', () => {
  const {states, unknowns} = expandReact(source, {file, resolveModule});
  assert.equal(states.length, 2);
  assert.ok(!unknowns.some(u => /DYNAMIC_CLASS/.test(u.code)), JSON.stringify(unknowns));
  const wide = states.find(s => s.choices.size === 'wide');
  // width.wide composes bar, which composes focusable
  assert.equal(wide.html.match(/<span class="([^"]*)"/)[1].split(' ').length, 3, wide.html);
});

test('vanilla-extract: lint finds the wide variant too wide for the column, at its line', () => {
  const result = analyzeReact(source, {file, resolveModule, pageCSS: 'body { margin: 0; }', viewport: {min: 320, max: 1280}, assumeText: true, sourceLines: true});
  const out = lint(result, {file: 'Card.tsx', source});
  assert.ok(out.some(f => f.severity === 'error' && f.line === 7 && /wide/.test(f.states)), JSON.stringify(out.filter(f => f.severity !== 'info'), null, 1));
});

test('vanilla-extract: without a module resolver, the imported styles are Unknown', () => {
  const {unknowns} = expandReact(source, {file});
  assert.ok(unknowns.some(u => /styles\./.test(u.message)), JSON.stringify(unknowns));
});

// Review of #206 (vanilla-extract and inline css): modules in memory.
const memory = files => (spec, from) => { const f = new URL(spec.endsWith('.ts') || spec.endsWith('.tsx') ? spec : `${spec}.ts`, `file://${from}`).pathname; return files[f] ? {file: f, source: files[f]} : null; };
const VE = `import { style, globalStyle } from '@vanilla-extract/css';\n`;
const card = body => `import * as s from './a.css';\nexport default function C() { ${body} }`;

test('vanilla-extract: a name the component binds itself is not the import it shadows', () => {
  const files = {'/p/a.css.ts': `${VE}export const root = style({ width: 600 });`};
  for (const body of [`const s = { root: 'other' }; return <div className={s.root} />;`]) {
    const {states, unknowns} = expandReact(card(body), {file: '/p/C.tsx', resolveModule: memory(files)});
    assert.ok(!states.some(st => /a_root|root_/.test(st.html)) && unknowns.length, body + JSON.stringify({states, unknowns}));
  }
  const named = expandReact(`import { root } from './a.css';\nexport default function C() { const root = 'other'; return <div className={root} />; }`, {file: '/p/C.tsx', resolveModule: memory(files)});
  assert.ok(named.unknowns.length && !/600px/.test(named.css.replace(/\s/g, '').match(/\.[\w-]*\{[^}]*\}/g)?.filter(r => named.states[0].html.includes(r.slice(1, r.indexOf('{'))))?.join('') ?? ''), JSON.stringify(named));
});

test('vanilla-extract: an element with no class value does not throw', () => {
  const files = {'/p/a.css.ts': `${VE}export const root = style({ width: 600 });`};
  assert.doesNotThrow(() => expandReact(card(`return <div className />;`), {file: '/p/C.tsx', resolveModule: memory(files)}));
});

test('vanilla-extract: a side-effect import of a .css.ts module is read (its globalStyle on a shared class applies)', () => {
  const files = {'/p/a.css.ts': `${VE}import './effect.css';\nimport { shared } from './shared.css';\nexport const root = style([shared]);`,
    '/p/shared.css.ts': `${VE}export const shared = style({ display: 'block' });`,
    '/p/effect.css.ts': `${VE}import { shared } from './shared.css';\nglobalStyle(\`\${shared} > p\`, { width: 600 });`};
  const {css} = expandReact(card(`return <div className={s.root}><p /></div>;`), {file: '/p/C.tsx', resolveModule: memory(files)});
  assert.match(css.replace(/\s/g, ''), /width:600px/);
});

test('vanilla-extract: a module that writes to its values (assignment, update) is Unknown, not read with the values before the write', () => {
  for (const write of [`rule.width = 600;`, `Object.assign(rule, { width: 600 });`]) {
    const files = {'/p/a.css.ts': `${VE}const rule = { width: 100 };\n${write}\nexport const root = style(rule);`};
    const {css, unknowns} = expandReact(card(`return <div className={s.root} />;`), {file: '/p/C.tsx', resolveModule: memory(files)});
    assert.ok(!/width:100px/.test(css.replace(/\s/g, '')) && unknowns.some(u => u.code === 'U_VANILLA_EXTRACT'), write + JSON.stringify({css, unknowns}));
  }
});

test('the CSS comparison tells a descendant combinator from a compound selector, with the class renamed', () => {
  const names = new Map([['focusable_x1', 'tokens.focusable']]);
  assert.notEqual(normalize('.focusable_x1 :focus-visible { outline: 0; }', names), normalize('.focusable_x1:focus-visible { outline: 0; }', names));
  assert.equal(normalize('.focusable_x1:focus-visible {\n  outline: 0;\n}', names), normalize('.focusable_x1:focus-visible { outline: 0; }', names));
});
