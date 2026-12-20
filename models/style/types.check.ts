// What the types of layout.ts refuse. `tsc -p models/style` (tests/style-layout.test.mjs) fails when an expect-error
// directive has no error under it, so each line below is shown to be refused, not only written down.
import { cell, flex, fr, grid, item, slot, toConfig } from './layout.ts';
import { compile } from './render.ts';

const leaf = item({ basis: 40 });
const row = flex({ gap: 8 }, [leaf, item({ basis: 0, grow: 1 })]);

// Accepted: a grid cell holding a flex row, an item with a written height holding a grid, a wrapping row of fixed items.
const page = grid({ columns: [120, fr(1)], rows: [40, 80], columnGap: 10 }, [
  cell({ column: [1, 2], row: [1, 3] }),
  cell({ column: [2, 3], row: [1, 2], padding: [4, 4, 4, 4] }, row),
  cell({ column: [2, 3], row: [2, 3], justify: 'center', width: 60, align: 'end', height: 20 }),
]);
const wrapped = flex({ wrap: true, gap: 4 }, [item({ basis: 50, height: 30 }, page), leaf]);
toConfig(page);
toConfig(wrapped, { height: 120 });

// A flex item's properties mean nothing in a grid (W_LAYOUT_DECLARATION_INERT, as a type error).
// @ts-expect-error
grid({ columns: [fr(1)], rows: [40] }, [leaf]);
// A grid cell in a flex row.
// @ts-expect-error
flex({}, [cell({ column: [1, 2], row: [1, 2] })]);
// An aligned cell without a width is sized by its content.
// @ts-expect-error
cell({ column: [1, 2], row: [1, 2], justify: 'center' });
// An aligned flex item without a height is sized by its content.
// @ts-expect-error
item({ basis: 10, align: 'center' });
// A flex row has no height of its own.
// @ts-expect-error
flex({ height: 60 }, [leaf]);
// A wrapping row sizes a line by the content of an auto-height item: no child there.
// @ts-expect-error
flex({ wrap: true }, [item({ basis: 50 }, row)]);
// A root flex row needs a height.
// @ts-expect-error
toConfig(row);
// Grid values are lengths or fr, not other units.
// @ts-expect-error
grid({ columns: ['1fr'], rows: [40] }, []);
// A slot in an auto-height item of a wrapping row: its content would size the line.
// @ts-expect-error
flex({ wrap: true }, [item({ basis: 50 }, slot('title'))]);
// compile needs a root flex row's height too.
// @ts-expect-error
compile(row, 'row');
// Accepted: slots in grid cells, in a flex row, and in a fixed-height item of a wrapping row.
compile(grid({ columns: [fr(1)], rows: [40] }, [cell({ column: [1, 2], row: [1, 2] }, slot('title'))]), 'card');
compile(flex({ wrap: true }, [item({ basis: 50, height: 20 }, slot('tag'))]), 'tags', { height: 40 });
// A text contract gives its string, or the characters with a maximum length: a length alone says nothing.
// @ts-expect-error
slot('title', { font: { family: 'Roboto', size: 16, lineHeight: 24 }, maxLength: 12 });

// Accepted: an auto row. Refused: a row size that is neither a length nor 'auto'.
grid({ columns: [fr(1)], rows: ['auto', 40] }, []);
// @ts-expect-error
grid({ columns: [fr(1)], rows: ['fit-content'] }, []);
