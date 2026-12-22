#!/usr/bin/env node
// veriss-linaria [options] <file.js|file.jsx|file.ts|file.tsx>...: the component linter (docs/component-lint.md) for React
// components styled with Linaria (css`` and styled.tag``), through veriss-react.
// Exit status 1 when any error is reported, 2 on a usage error.
import {runLint} from 'veriss-adapter-core/cli';

// (The relative imports are read from the file system: the components a component renders are checked by their
// summaries, and the plain stylesheets the components import are the page's: ADR-0031 stage 5.)
const analyze = async () => {
  const [{analyzeLinaria}, {nodeModuleResolver}] = await Promise.all([import('../src/index.mjs'), import('veriss-react/resolve-node')]);
  const resolveModule = nodeModuleResolver();
  return (source, options) => analyzeLinaria(source, {resolveModule, ...options});
};
const adapters = {'.js': analyze, '.jsx': analyze, '.ts': analyze, '.tsx': analyze};
process.exitCode = await runLint({argv: process.argv.slice(2), adapters, name: 'veriss-linaria'});
