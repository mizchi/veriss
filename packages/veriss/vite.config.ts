import {defineConfig} from 'vite-plus';
import {isEngine, wrapEngine} from '../../tools/finding-set/wrap.mjs';

export default defineConfig({
  // tools/finding-set: record what every analysis of the run reports.
  plugins: process.env.VERISS_FINDINGS_OUT
    ? [{name: 'veriss-finding-set', transform: (source: string, id: string) => isEngine(id) ? wrapEngine(source) : undefined}]
    : [],
  test: {
    include: ['test/**/*.test.{mjs,ts}'],
    // As node --test: no limit per test. The fuzz and budget tests take seconds, more on a loaded machine.
    testTimeout: 0,
    hookTimeout: 0,
  },
});
