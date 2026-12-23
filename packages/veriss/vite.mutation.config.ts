import {defineConfig} from 'vite-plus';

// The tests mutation testing runs (mutator.config.ts): only those that test a mutated module directly. The rest of the
// suite reaches the arithmetic through whole analyses: a surviving mutant would run hundreds of those tests (hours in
// all), and one of them failing says little about where. Add a module's own tests here with its include.
export default defineConfig({
  test: {
    include: ['test/linear*.test.{mjs,ts}', 'test/region*.test.{mjs,ts}', 'test/span-index.test.mjs', 'test/lengths.test.ts', 'test/flex-exact.test.ts', 'test/grid-exact.test.ts',
      'test/positioned-exact.test.ts', 'test/subgrid-exact.test.ts',
      'test/calc-exact.test.ts', 'test/auto-table-exact.test.ts'],
    testTimeout: 0,
  },
});
