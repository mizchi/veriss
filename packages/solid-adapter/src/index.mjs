// veriss-solid: Solid components checked by veriss. One implementation: the React adapter reads JSX in Solid's dialect
// (jsx: 'solid': class, classList, style objects as Solid writes them, and solid-js's Show / For / Index / Switch /
// Match as branches; jsx: 'solid2' for Solid 2.0's class objects and arrays and its Loading / Errored / Reveal / Repeat)
// and solid-styled-components' styled and css. This package names that entry point, and names its Unknowns for Solid
// (U_SOLID_*, where the React adapter says U_REACT_*).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expandReact, analyzeReact, importSources } from 'veriss-react';

const solidCode = code => code.replace(/^U_REACT_/, 'U_SOLID_');
const renamed = list => list?.map(u => ({ ...u, code: solidCode(u.code) }));

// The Solid major version a component is written for: options.solid (1 or 2); else 2 when it imports @solidjs/web (2.0's
// only); else the major of the solid-js in the node_modules nearest its file (options.file, as the CLI gives it); else 1.
// (The node_modules folders, not require.resolve: a package manager's bin shim sets NODE_PATH to its hoisted packages,
// where another solid-js than the component's own can be.)
export function solidVersion(source, { solid, file } = {}) {
  if (solid !== undefined) {
    if (solid !== 1 && solid !== 2) throw new TypeError(`solid: 1 or 2, not ${solid}`);
    return solid;
  }
  if (importSources(source).includes('@solidjs/web')) return 2;
  for (let dir = file ? dirname(file) : null; dir; dir = dirname(dir) === dir ? null : dirname(dir)) {
    const manifest = join(dir, 'node_modules', 'solid-js', 'package.json');
    if (existsSync(manifest)) return Number(JSON.parse(readFileSync(manifest, 'utf8')).version.split('.')[0]) >= 2 ? 2 : 1;
  }
  return 1;
}

const jsxOf = (source, options) => solidVersion(source, options) === 2 ? 'solid2' : 'solid';

export function expandSolid(source, { solid, ...options } = {}) {
  const out = expandReact(source, { ...options, jsx: jsxOf(source, { solid, file: options.file }) });
  return { ...out, unknowns: renamed(out.unknowns) };
}

export function analyzeSolid(source, { solid, ...options } = {}) {
  const out = analyzeReact(source, { ...options, jsx: jsxOf(source, { solid, file: options.file }) });
  return { ...out, unknowns: renamed(out.unknowns) };
}
