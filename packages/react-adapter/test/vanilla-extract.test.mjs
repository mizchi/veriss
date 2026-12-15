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
  for (const [cls, name] of [...names].sort((a, b) => b[0].length - a[0].length)) out = out.split(cls).join(`{${name}}`);
  return out.replace(/\s+/g, ' ').replace(/ ?([{};:>,]) ?/g, '$1').trim();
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
  const expected = normalize(real.css, realNames).replace(/color:var\(--[\w-]+\);/, '').replace(/:root,?\{[^}]*\}|\.\{themeClass\}\{[^}]*\}|\.Card_themeClass__\w+\{[^}]*\}/, '');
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
