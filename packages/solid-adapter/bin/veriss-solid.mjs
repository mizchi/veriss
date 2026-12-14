#!/usr/bin/env node
// veriss-solid [options] <file.jsx|file.tsx|file.js|file.ts>...: the component linter (docs/component-lint.md) for Solid
// components (class, classList, solid-js control flow, solid-styled-components), through veriss-react.
// Exit status 1 when any error is reported, 2 on a usage error.
import {runLint} from 'veriss-adapter-core/cli';

const analyze = async () => (await import('../src/index.mjs')).analyzeSolid;
const adapters = {'.js': analyze, '.jsx': analyze, '.ts': analyze, '.tsx': analyze};
process.exitCode = await runLint({argv: process.argv.slice(2), adapters, name: 'veriss-solid'});
