#!/usr/bin/env node
// veriss-tsrx [--target solid|react|isle] [options] <file.tsrx>...: the component linter (docs/component-lint.md) for
// TSRX components; the .tsrx modules a file imports are resolved, and their components checked by summaries. Exit status 1 when any error is reported, 2 on a usage error. `--target` is taken here rather than
// in runLint, whose options every adapter shares; without it, each file's target is what it imports.
import {readFileSync} from 'node:fs';
import {runLint} from 'veriss-adapter-core/cli';

const targets = ['solid', 'react', 'isle'];
const argv = process.argv.slice(2);
let target;
const at = argv.findIndex((a) => a === '--target' || a.startsWith('--target='));
if (at >= 0) {
  const [flag] = argv.splice(at, 1);
  target = flag.includes('=') ? flag.slice('--target='.length) : argv.splice(at, 1)[0];
  if (!targets.includes(target)) {
    console.error(`veriss-tsrx: --target takes ${targets.join(', ')}; got ${target ?? 'nothing'}`);
    process.exit(2);
  }
}
const analyze = async () => {
  const {analyzeTsrx} = await import('../src/index.mjs');
  // The .tsrx modules a file imports are read from disk: its children are checked by their summaries (ADR 0031).
  const resolve = file => { try { return readFileSync(file, 'utf8'); } catch { return undefined; } };
  return (source, options) => analyzeTsrx(source, {...options, resolve, ...(target ? {target} : {})});
};
process.exitCode = await runLint({argv, adapters: {'.tsrx': analyze}, name: 'veriss-tsrx'});
