#!/usr/bin/env node
// veriss-tsrx [--target solid|react|isle] [--component Name] [options] <file.tsrx>...: the component linter
// (docs/component-lint.md) for TSRX components; the .tsrx modules a file imports are resolved, and their components
// checked by summaries. Exit status 1 when any error is reported, 2 on a usage error. `--target` and `--component` are
// taken here rather than in runLint, whose options every adapter shares; without --target, each file's target is what
// it imports, and without --component a module must export one component (or a default).
import {readFileSync} from 'node:fs';
import {runLint} from 'veriss-adapter-core/cli';

const targets = ['solid', 'react', 'isle'];
const argv = process.argv.slice(2);
// `--name value` or `--name=value`, taken out of argv; undefined when absent, null when the value is missing.
const take = name => {
  const at = argv.findIndex((a) => a === name || a.startsWith(`${name}=`));
  if (at < 0) return undefined;
  const [flag] = argv.splice(at, 1);
  const value = flag.includes('=') ? flag.slice(name.length + 1) : argv[at]?.startsWith('-') ? undefined : argv.splice(at, 1)[0];
  return value || null;
};
const target = take('--target');
const component = take('--component');
if (component === null) {
  console.error('veriss-tsrx: --component takes the name of a component');
  process.exit(2);
}
if (target !== undefined) {
  if (!targets.includes(target)) {
    console.error(`veriss-tsrx: --target takes ${targets.join(', ')}; got ${target || 'nothing'}`);
    process.exit(2);
  }
}
const analyze = async () => {
  const {analyzeTsrx} = await import('../src/index.mjs');
  // The .tsrx modules a file imports are read from disk: its children are checked by their summaries (ADR 0031).
  const resolve = file => { try { return readFileSync(file, 'utf8'); } catch { return undefined; } };
  return (source, options) => analyzeTsrx(source, {...options, resolve, ...(target ? {target} : {}), ...(component ? {component} : {})});
};
process.exitCode = await runLint({argv, adapters: {'.tsrx': analyze}, name: 'veriss-tsrx'});
