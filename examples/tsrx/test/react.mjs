// The oracle of the value dialect: a .tsrx module compiled by the TSRX React target (@tsrx/react), whose output keeps
// the language's values (an @for item is the item, its index a number), rendered by react-dom/server to static markup.
import {createRequire} from 'node:module';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {transform} from 'esbuild';
import {compile} from '@tsrx/react';

const require = createRequire(import.meta.url);
const dir = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.ssr-'));
let n = 0;
const local = name => pathToFileURL(require.resolve(name)).href;

/** The component's markup as react-dom/server renders the TSRX React target's output (renderToStaticMarkup). */
export async function renderReact(source, props = {}, filename = 'Component.tsrx') {
  const {code: tsx} = compile(source, filename);
  const {code} = await transform(tsx, {loader: 'tsx', jsx: 'automatic', format: 'esm'});
  const file = join(dir, `r${n++}.mjs`);
  writeFileSync(file, code.replace(/from ['"](react(?:\/jsx-runtime)?|@tsrx\/react\/[\w/-]+)['"]/g, (m, name) => `from '${local(name)}'`));
  const React = await import(local('react'));
  const {renderToStaticMarkup} = await import(local('react-dom/server'));
  const Component = (await import(pathToFileURL(file).href)).default;
  return renderToStaticMarkup(React.createElement(Component, props));
}
