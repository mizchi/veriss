// The veriss tarball as it ships, for the packaging tests: built and packed in a copy, because the package's own dist/
// holds the stubs that every other test running beside this one imports (packages/veriss/scripts/build.mjs).
import {spawnSync} from 'node:child_process';
import {cp, rm} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../packages/veriss/', import.meta.url));

/** Leaves the .tgz in `destination`; returns the last command's result (status, stdout, stderr). */
export async function packVeriss(destination) {
  const copy = join(destination, 'veriss-build');
  await cp(root, copy, {recursive: true, filter: path => !/^(?:node_modules|dist|\.mutator)(?:\/|$)/.test(relative(root, path))});
  const built = spawnSync(process.execPath, ['scripts/build.mjs', '--out', join(copy, 'dist')], {cwd: root, encoding: 'utf8'});
  const result = built.status !== 0 ? built : spawnSync('pnpm', ['pack', '--config.ignore-scripts=true', '--pack-destination', destination], {cwd: copy, encoding: 'utf8'});
  await rm(copy, {recursive: true, force: true});
  return result;
}
