// A module of packages/veriss/src/ as a browser loads it: types removed (the code keeps its lines and columns) and its
// relative imports named .mjs. For the pages and e2e specs that serve the runtime from its source, without a build.
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const src = new URL('../packages/veriss/src/', import.meta.url);

/** The JavaScript of `<name>.ts`; serve it as `<name>.mjs`, beside the modules it imports. */
export const browserModule = name =>
  stripTypeScriptTypes(readFileSync(new URL(`${name}.ts`, src), 'utf8')).replace(/(\bfrom\s*['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.mjs$2');
