#!/usr/bin/env node
// veriss-tsrx [options] <file.tsrx>...: the component linter (docs/component-lint.md) for TSRX components, compiled by
// the TSRX Solid target and read through veriss-solid. Exit status 1 when any error is reported, 2 on a usage error.
import {runLint} from 'veriss-adapter-core/cli';

const analyze = async () => (await import('../src/index.mjs')).analyzeTsrx;
process.exitCode = await runLint({argv: process.argv.slice(2), adapters: {'.tsrx': analyze}, name: 'veriss-tsrx'});
