#!/usr/bin/env node
// veriss-solid [options] <file.jsx|file.tsx|file.js|file.ts>...: the component linter (docs/component-lint.md) for Solid
// components (class, classList, solid-js control flow, solid-styled-components), through veriss-react.
// Exit status 1 when any error is reported, 2 on a usage error.
import {runLint} from 'veriss-adapter-core/cli';
import {createSourceStore} from 'veriss-adapter-core';

// (The relative imports are read from the file system: the components a component renders are checked by their
// summaries, and the plain stylesheets the components import are the page's: ADR-0031 stage 5. They are read through
// one store for the run (ADR-0032): each child's summary is made once for all the files checked.)
const store = createSourceStore();
const analyze = async () => {
  const [{analyzeSolid}, {nodeModuleResolver}] = await Promise.all([import('../src/index.mjs'), import('veriss-react/resolve-node')]);
  const resolveModule = nodeModuleResolver({store});
  return (source, options) => analyzeSolid(source, {resolveModule, ...options});
};
const adapters = {'.js': analyze, '.jsx': analyze, '.ts': analyze, '.tsx': analyze};
process.exitCode = await runLint({argv: process.argv.slice(2), adapters, name: 'veriss-solid', store});
