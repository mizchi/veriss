// The real thing, for fidelity checks: babel-preset-solid's SSR output rendered by solid-js/web (server build) to a
// string, and solid-styled-components' CSS (goober's extractCss) collected for that render.
import {createRequire} from 'node:module';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {transform} from 'esbuild';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const dir = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.ssr-'));
let n = 0;
const local = name => pathToFileURL(require.resolve(name)).href;

/** The component's markup (no hydration keys) and the CSS solid-styled-components inserted for it. */
export async function renderSolid(source, props = {}, filename = 'Component.tsx') {
  // (esbuild strips the types and keeps the JSX for Solid's compiler)
  const {code: plain} = await transform(source, {loader: 'tsx', jsx: 'preserve', format: 'esm'});
  const {code} = await babel.transformAsync(plain, {filename: filename.replace(/\.tsx?$/, '.jsx'), babelrc: false, configFile: false,
    presets: [[require.resolve('babel-preset-solid'), {generate: 'ssr', hydratable: false}]]});
  const file = join(dir, `c${n++}.mjs`);
  writeFileSync(file, code.replace(/from ['"](solid-js(?:\/web)?|solid-styled-components)['"]/g, (m, name) => `from '${local(name)}'`));
  // (module-level css`` inserts its rules when the module is imported: the sheet is emptied before that)
  const web = await import(local('solid-js/web'));
  const ssc = await import(local('solid-styled-components'));
  ssc.extractCss();
  const Component = (await import(pathToFileURL(file).href)).default;
  const html = web.renderToString(() => web.createComponent(Component, props));
  return {html, css: ssc.extractCss()};
}
