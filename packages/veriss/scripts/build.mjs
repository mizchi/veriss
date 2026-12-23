// Fills dist/, which package.json's exports and bin/ point at (Node does not strip types under node_modules, so the
// TypeScript sources cannot be shipped).
//   node scripts/build.mjs          the package as it ships: every src/ module compiled to dist/<same path>.mjs
//   node scripts/build.mjs --stub   for the workspace: dist/ re-exports src/, so an edit needs no build and a module is
//                                   loaded once whether it is imported by the package's name or by its path in src/
//   --out <dir>                     another directory than dist/
// The workspace root's `prepare` (pnpm install) writes the stubs. `prepack` (pnpm pack, and a git dependency's install)
// builds; `postpack` puts the stubs back. Not this package's own `prepare`: pack runs it after `prepack`, and the
// tarball would hold the stubs.
import {cpSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url)), src = join(root, 'src');
const {values} = parseArgs({options: {stub: {type: 'boolean', default: false}, out: {type: 'string', default: join(root, 'dist')}}});
const out = resolve(values.out);

const files = readdirSync(src, {recursive: true, withFileTypes: true}).filter(e => e.isFile()).map(e => relative(src, join(e.parentPath, e.name)));
const declaration = /\.d\.m?ts$/;
const modules = files.filter(f => /\.(?:mjs|ts)$/.test(f) && !declaration.test(f));
// Hand-written declarations, stylesheets, JSON and licenses keep their names.
const assets = files.filter(f => !modules.includes(f));
const compiled = file => file.replace(/\.ts$/, '.mjs');

rmSync(out, {recursive: true, force: true});
if (values.stub) {
  for (const file of modules) write(compiled(file), `export * from ${JSON.stringify(from(file))};\n`);
  for (const file of modules.filter(f => f.endsWith('.ts'))) write(file.replace(/\.ts$/, '.d.mts'), `export * from ${JSON.stringify(from(file))};\n`);
  for (const file of assets) { const to = join(out, file); mkdirSync(dirname(to), {recursive: true}); symlinkSync(relative(dirname(to), join(src, file)), to); }
} else {
  process.chdir(root); // the declarations are named relative to the working directory, whatever `cwd` says
  const {build} = await import('vite-plus/pack');
  await build({
    config: false, cwd: root, outDir: out, clean: false, logLevel: 'warn',
    entry: modules.map(f => join(src, f)), root: src, unbundle: true, treeshake: false,
    format: 'esm', platform: 'neutral', target: false, fixedExtension: true, sourcemap: false,
    deps: {neverBundle: [/^node:/, /^[^./]/]},
    // Declarations of the TypeScript modules only: those of the .mjs entry points are written by hand.
    dts: {tsconfig: join(root, 'tsconfig.json'), oxc: {}},
  });
  for (const file of assets) cpSync(join(src, file), join(out, file));
}

function from(file) {
  const path = relative(dirname(join(out, file)), join(src, file));
  return path.startsWith('.') ? path : `./${path}`;
}
function write(file, text) { const to = join(out, file); mkdirSync(dirname(to), {recursive: true}); writeFileSync(to, text); }
