// The real thing, for fidelity checks: babel-preset-solid 2.0's SSR output rendered by @solidjs/web (server build) to a
// string. Solid 2.0 cannot share a package with the 1.x that veriss-solid's own tests render with (@solidjs/web asks for
// solid-js 2), so its checks live here.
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

/** The component's markup as Solid 2.0 renders it on the server (no hydration keys). */
export async function renderSolid2(source, props = {}, filename = 'Component.tsx') {
  // (esbuild strips the types and keeps the JSX for Solid's compiler)
  const {code: plain} = await transform(source, {loader: 'tsx', jsx: 'preserve', format: 'esm'});
  const {code} = await babel.transformAsync(plain, {filename: filename.replace(/\.tsx?$/, '.jsx'), babelrc: false, configFile: false,
    presets: [[require.resolve('babel-preset-solid'), {generate: 'ssr', hydratable: false}]]});
  const file = join(dir, `c${n++}.mjs`);
  writeFileSync(file, code.replace(/from ['"](solid-js|@solidjs\/web)['"]/g, (m, name) => `from '${local(name)}'`));
  const web = await import(local('@solidjs/web'));
  const Component = (await import(pathToFileURL(file).href)).default;
  return web.renderToString(() => web.createComponent(Component, props));
}
