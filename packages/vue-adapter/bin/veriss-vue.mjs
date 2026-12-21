#!/usr/bin/env node
// veriss-vue [options] <file.vue>...: the component linter (docs/component-lint.md) for Vue 3 single-file components.
// Exit status 1 when any error is reported, 2 on a usage error.
import {runLint} from 'veriss-adapter-core/cli';
import {createSourceStore} from 'veriss-adapter-core';

const adapters = {'.vue': async () => (await import('../src/index.mjs')).analyzeVue};
process.exitCode = await runLint({argv: process.argv.slice(2), adapters, name: 'veriss-vue', store: createSourceStore()});
