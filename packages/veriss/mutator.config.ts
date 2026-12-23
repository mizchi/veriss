import {defineConfig} from '@mizchi/mutator';

// Mutation testing of the exact arithmetic every verdict rests on. A module is added here once its own unit tests
// (vite.mutation.config.ts) detect its mutants; equivalent mutants are recorded with a reason in mutator.accepted.json.
export default defineConfig({
  runner: 'vitest',
  vitestConfig: 'vite.mutation.config.ts',
  include: ['src/layout/linear.mjs', 'src/layout/region.mjs'],
});
