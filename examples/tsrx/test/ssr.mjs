// The real thing, for fidelity checks: a .tsrx module compiled by the TSRX Solid target (@tsrx/solid), then
// babel-preset-solid 2.0's SSR output of that rendered by @solidjs/web to a string.
import {createRequire} from 'node:module';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {transform} from 'esbuild';
import {compile} from '@tsrx/solid';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const dir = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.ssr-'));
let n = 0;
const local = name => pathToFileURL(require.resolve(name)).href;

/** The component's markup as Solid 2.0 renders the TSRX Solid target's output on the server (no hydration keys). */
export async function renderTsrx(source, props = {}, filename = 'Component.tsrx') {
  const {code: tsx} = compile(source, filename);
  // (esbuild strips the types and keeps the JSX for Solid's compiler)
  const {code: plain} = await transform(tsx, {loader: 'tsx', jsx: 'preserve', format: 'esm'});
  const {code} = await babel.transformAsync(plain, {filename: filename.replace(/\.tsrx$/, '.jsx'), babelrc: false, configFile: false,
    presets: [[require.resolve('babel-preset-solid'), {generate: 'ssr', hydratable: false}]]});
  const file = join(dir, `c${n++}.mjs`);
  writeFileSync(file, code.replace(/from ['"](solid-js|@solidjs\/web|@tsrx\/solid\/iterable)['"]/g, (m, name) => `from '${local(name)}'`));
  const web = await import(local('@solidjs/web'));
  const Component = (await import(pathToFileURL(file).href)).default;
  return web.renderToString(() => web.createComponent(Component, props));
}
