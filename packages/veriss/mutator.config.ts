import {defineConfig} from '@mizchi/mutator';

// Mutation testing of the exact arithmetic every verdict rests on, and of the item models built on it. A module is added here once its own unit tests
// (vite.mutation.config.ts) detect its mutants; equivalent mutants are recorded with a reason in mutator.accepted.json.
export default defineConfig({
  runner: 'vitest',
  vitestConfig: 'vite.mutation.config.ts',
  include: ['src/layout/linear.ts', 'src/layout/region.ts', 'src/layout/lengths.ts', 'src/layout/flex.ts', 'src/layout/grid.ts',
    'src/layout/positioned.ts', 'src/layout/subgrid.ts',
    'src/layout/math-functions.ts', 'src/layout/calc-px.ts', 'src/layout/calc-syntax.ts', 'src/layout/auto-table.ts'],
});
