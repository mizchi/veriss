// grid.ts: track lists, named areas and where each item goes. The e2e (layout-grid-placement) compares place() with
// three browsers on generated grids; here each rule is worked out by hand.
import {expect, test} from 'vite-plus/test';
import {q} from '../src/layout/linear.ts';
import {expandTracks, parseAreas, place, tracks} from '../src/layout/grid.ts';
import type {PlaceOptions} from '../src/layout/grid.ts';

/** Places items written "row, column" and draws them as "row/column+rows x columns", in document order. */
function put(items: string[], columns: number, options: PlaceOptions = {}): string[] {
  const placed = place(items.map((item, box) => { const [row, column] = item.split(','); return {box, style: {'grid-row': row.trim(), 'grid-column': column.trim()}}; }), columns, options);
  expect(placed.length).toBe(items.length);
  return placed.sort((a, b) => a.box - b.box).map(p => `${p.row}/${p.start}+${p.rowSpan}x${p.span}`);
}
const thrown = (f: () => unknown): any => { try { f(); } catch (error) { return error; } throw new Error('did not throw'); };

test('dense: an item locked to a row takes the first hole in it, before earlier items too', () => {
  const items = ['1, 2', '1, span 2', '1, auto'];
  expect(put(items, 5)).toEqual(['0/1+1x1', '0/2+1x2', '0/4+1x1']);
  expect(put(items, 5, {dense: true})).toEqual(['0/1+1x1', '0/2+1x2', '0/0+1x1']);
});

test('sparse: the cursor only moves forward, and items with lines go first', () => {
  expect(put(['auto, auto', 'auto, auto', 'auto, auto'], 2)).toEqual(['0/0+1x1', '0/1+1x1', '1/0+1x1']);
  // span 2 does not fit in the last column: the hole stays empty.
  expect(put(['auto, span 2', 'auto, span 2', 'auto, auto'], 3)).toEqual(['0/0+1x2', '1/0+1x2', '1/2+1x1']);
  expect(put(['auto, span 2', 'auto, span 2', 'auto, auto'], 3, {dense: true})).toEqual(['0/0+1x2', '1/0+1x2', '0/2+1x1']);
  // Both lines, then a row alone, then the rest, whatever the document order.
  expect(put(['auto, auto', '1, auto', '1, 1'], 3)).toEqual(['0/2+1x1', '0/1+1x1', '0/0+1x1']);
  expect(put(['1 / span 2, 1', 'auto, auto', 'auto, auto', 'auto, auto'], 2)).toEqual(['0/0+2x1', '0/1+1x1', '1/1+1x1', '2/0+1x1']);
  // An item over several rows needs every cell free.
  expect(put(['2, 2', 'span 2, auto', 'span 2, auto'], 2)).toEqual(['1/1+1x1', '0/0+2x1', '2/0+2x1']);
  expect(put(['2, 2', 'auto, 1 / span 2'], 2)).toEqual(['1/1+1x1', '0/0+1x2']);
  // Only its own rows and columns count: the row below is taken here.
  expect(put(['2, 1', '1, auto'], 2)).toEqual(['1/0+1x1', '0/0+1x1']);
  expect(put(['1, auto', '2, auto'], 2)).toEqual(['0/0+1x1', '1/0+1x1']);
});

test('a column alone: the next row where it is free, never back of the cursor', () => {
  expect(put(['auto, 2', 'auto, 1', 'auto, 2'], 2)).toEqual(['0/1+1x1', '1/0+1x1', '1/1+1x1']);
  expect(put(['auto, 2', 'auto, 1', 'auto, 2'], 2, {dense: true})).toEqual(['0/1+1x1', '0/0+1x1', '1/1+1x1']);
  expect(put(['1, 1', '2, 1', 'auto, 1'], 2)).toEqual(['0/0+1x1', '1/0+1x1', '2/0+1x1']);
  // In a column before the cursor's: from the next row on, though the cell is free.
  expect(put(['auto, 2', 'auto, 1'], 3)).toEqual(['0/1+1x1', '1/0+1x1']);
});

test('a row alone: past the items placed earlier in that row, in the explicit columns', () => {
  expect(put(['1, 3', '1, span 2', '1, auto'], 4)).toEqual(['0/2+1x1', '0/0+1x2', '0/3+1x1']);
  expect(put(['1 / span 2, auto', '2, auto', '2, auto'], 3)).toEqual(['0/0+2x1', '1/1+1x1', '1/2+1x1']);
  expect(put(['2, 1', '1 / span 2, auto'], 2)).toEqual(['1/0+1x1', '0/1+2x1']);
  expect(() => put(['3, 1', '3, span 2'], 2)).toThrow('An item locked to grid row 3 does not fit in the explicit columns');
  expect(put(['3, 1', '3, span 2'], 3)).toEqual(['2/0+1x1', '2/1+1x2']);
});

test('lines: start / end, start / span N, and negative lines from the end of the explicit grid', () => {
  expect(put(['1, 2 / 4', '2 / 4, 1', '1, 1'], 3)).toEqual(['0/1+1x2', '1/0+2x1', '0/0+1x1']);
  expect(put(['1, 2 / 3'], 2)).toEqual(['0/1+1x1']);
  expect(put(['1, 1 / -1', '2, -2', '3, -3 / span 2'], 3)).toEqual(['0/0+1x3', '1/2+1x1', '2/1+1x2']);
  expect(put(['-2, 1', '1 / -1, 2'], 2, {explicitRows: 3})).toEqual(['2/0+1x1', '0/1+3x1']);
  expect(put(['1/3, 1  /  span  2'], 2)).toEqual(['0/0+2x2']);
  // Without listed rows, a negative row line has nothing to count from; nor has a line before the first.
  for (const [item, options] of [['-1, 1', {}], ['1 / -1, 1', {}], ['1, -4', {}], ['-5, 1', {explicitRows: 3}], ['1, 0', {}], ['1, 1.5', {}], ['x 1, 1', {}], ['1, 1 x', {}], ['span 0, 1', {}]] as const) expect(() => put([item], 2, options), item).toThrow(/Use numeric grid-(row|column), start \/ end, or start \/ span N/);
  expect(put(['1, -3'], 2)).toEqual(['0/0+1x1']);
  expect(() => put(['1, 2 / 2'], 2)).toThrow('grid-column: 2 / 2 ends at or before its start');
  expect(() => put(['3 / 1, 1'], 2)).toThrow('grid-row: 3 / 1 ends at or before its start');
  expect(put(['1, 11 / 13', '12 / span  11, 1', '1 / 12, 2'], 14)).toEqual(['0/10+1x2', '11/0+11x1', '0/1+11x1']);
  expect(put(['span  2, 1'], 2)).toEqual(['0/0+2x1']);
  for (const item of ['span 2x, 1', 'xspan 2, 1']) expect(() => put([item], 2), item).toThrow('Use numeric grid-row');
});

test('named areas place an item on both axes', () => {
  const areas = parseAreas('"head head" "nav main" "nav ."');
  expect(put(['area:head, area:head', 'area:nav, area:nav', 'main, main', 'auto, auto'], 2, {areas})).toEqual(['0/0+1x2', '1/0+2x1', '1/1+1x1', '2/1+1x1']);
  const missing = thrown(() => put(['auto, foot'], 2, {areas}));
  expect([missing.code, missing.unknownArea, missing.message]).toEqual(['U_LAYOUT_CSS', 'foot', "grid-column: foot names no area of the parent's grid-template-areas (Chromium places it on implicit lines)"]);
  expect(thrown(() => put(['auto, foot'], 2)).unknownArea).toBe('foot');
  expect(() => put(['1, span'], 2, {areas})).toThrow('Use numeric grid-column');
  expect(put(['-side, -side'], 1, {areas: parseAreas('"-side"')})).toEqual(['0/0+1x1']);
  const wide = thrown(() => put(['auto, auto'], 1, {areas}));
  expect([wide.code, wide.message]).toEqual(['U_LAYOUT_CSS', 'grid-template-areas has 2 columns but grid-template-columns 1: the extra columns are implicit']);
  expect(put(['auto, auto'], 3, {areas})).toEqual(['0/0+1x1']);
  for (const name of ['wingspan', 'spandrel']) expect(put([`${name}, ${name}`], 1, {areas: parseAreas(`"${name}"`)}), name).toEqual(['0/0+1x1']);
  expect(() => put(['1, SPAN'], 2, {areas})).toThrow('Use numeric grid-column');
});

test('what an explicit grid cannot hold is an error that names the item', () => {
  const at = (items: string[], columns: number, options: PlaceOptions = {}) => { const {code, box, axis} = thrown(() => put(items, columns, options)); return {code, box, axis}; };
  expect(at(['1, 1', 'auto, span 3'], 2)).toEqual({code: 'E_LAYOUT_PLACEMENT', box: 1, axis: 'inline'});
  expect(at(['auto, 2 / span 2'], 2)).toEqual({code: 'E_LAYOUT_PLACEMENT', box: 0, axis: 'inline'});
  expect(at(['auto, 2 / span 2'], 2, {subgridColumns: true})).toEqual({code: 'E_LAYOUT_SUBGRID_PLACEMENT', box: 0, axis: 'inline'});
  expect(at(['1, 1', '1, 1'], 2)).toEqual({code: 'E_LAYOUT_OVERLAP', box: 1, axis: undefined});
  expect(at(['1, 1', '1 / span 2, 1 / span 2'], 2)).toEqual({code: 'E_LAYOUT_OVERLAP', box: 1, axis: undefined});
  // A subgrid's inherited rows.
  expect(put(['auto, auto', 'auto, auto'], 1, {rows: 2})).toEqual(['0/0+1x1', '1/0+1x1']);
  expect(at(['auto, auto', 'auto, auto'], 1, {rows: 1})).toEqual({code: 'E_LAYOUT_SUBGRID_PLACEMENT', box: 1, axis: 'block'});
  expect(at(['span 2, auto'], 1, {rows: 1})).toEqual({code: 'E_LAYOUT_SUBGRID_PLACEMENT', box: 0, axis: 'block'});
  // At most 2048 rows.
  expect(put(['span 2048, auto'], 1)).toEqual(['0/0+2048x1']);
  expect(put(['2048, 1'], 1)).toEqual(['2047/0+1x1']);
  expect(() => put(['span 2049, auto'], 1)).toThrow('Use grid rows within 1..2048');
  expect(() => put(['2049, 1'], 1)).toThrow('Use grid rows within 1..2048');
  expect(() => put(['span 2048, auto', 'auto, auto'], 1)).toThrow('Grid row limit exceeded');
  expect(() => put([`span ${'9'.repeat(20)}, auto`], 1)).toThrow('Use grid rows within 1..2048');
  expect(at([`auto, span ${'9'.repeat(20)}`], 1).code).toBe('E_LAYOUT_PLACEMENT');
  const message = (items: string[], options: PlaceOptions = {}) => thrown(() => put(items, 1, options)).message;
  expect(message(['auto, 2'])).toBe('Child placement is outside the explicit columns');
  expect(message(['auto, 2'], {columnFlow: true, explicitRows: 1})).toBe('Child placement is outside the explicit columns');
  expect(message(['1, 1', '1, 1'])).toBe('Grid items overlap without an overlay contract');
  expect(message(['span 2, auto'], {rows: 1})).toBe('Subgrid cannot create implicit rows or clamp items beyond its inherited rows');
});

test('by columns: the listed rows bound each column', () => {
  const column = (items: string[], columns: number, explicitRows: number, dense = false) => put(items, columns, {columnFlow: true, explicitRows, dense});
  expect(column(['auto, auto', 'auto, auto', 'auto, auto'], 2, 2)).toEqual(['0/0+1x1', '1/0+1x1', '0/1+1x1']);
  expect(column(['span 2, auto', 'span 2, auto', 'auto, auto'], 2, 3)).toEqual(['0/0+2x1', '0/1+2x1', '2/1+1x1']);
  expect(column(['span 2, auto', 'span 2, auto', 'auto, auto'], 2, 3, true)).toEqual(['0/0+2x1', '0/1+2x1', '2/0+1x1']);
  // A column alone: from that column's cursor; dense from its start.
  expect(column(['2, 1', 'span 2, 1', 'auto, 1'], 1, 5)).toEqual(['1/0+1x1', '2/0+2x1', '4/0+1x1']);
  expect(column(['2, 1', 'span 2, 1', 'auto, 1'], 1, 5, true)).toEqual(['1/0+1x1', '2/0+2x1', '0/0+1x1']);
  // A row alone: the next column where it is free.
  expect(column(['auto, auto', '1, auto', '1, auto'], 3, 2)).toEqual(['0/0+1x1', '0/1+1x1', '0/2+1x1']);
  expect(column(['2, auto', '1, auto'], 2, 2)).toEqual(['1/0+1x1', '0/1+1x1']);
  expect(column(['2, auto', '1, auto'], 2, 2, true)).toEqual(['1/0+1x1', '0/0+1x1']);
  expect(column(['1, 1', 'auto, auto', '1 / span 2, 2', 'auto, auto'], 3, 2)).toEqual(['0/0+1x1', '1/0+1x1', '0/1+2x1', '0/2+1x1']);
  expect(column(['1, 1 / span 2', 'auto, span 2'], 2, 2)).toEqual(['0/0+1x2', '1/0+1x2']);
  expect(column(['auto, auto', '2, 1', 'auto, 1'], 2, 3)).toEqual(['2/0+1x1', '1/0+1x1', '0/0+1x1']);
  // Implicit columns and rows, overlaps, and rows that are not listed.
  const implicit = 'grid-auto-flow: column would make an implicit column or row here';
  expect(() => column(['auto, auto', 'auto, auto'], 1, 1)).toThrow(implicit);
  expect(() => column(['span 3, auto'], 1, 2)).toThrow(implicit);
  expect(() => column(['2 / span 2, 1'], 1, 2)).toThrow(implicit);
  expect(() => column(['1, 1', '2, 1', 'auto, 1'], 2, 2)).toThrow(implicit);
  expect(() => column(['1, 1', '1, auto'], 1, 2)).toThrow(implicit);
  expect(() => put(['auto, auto'], 1, {columnFlow: true})).toThrow('grid-auto-flow: column needs grid-template-rows to list the rows');
  const {code, box, axis} = thrown(() => column(['1, 1', 'auto, span 2'], 1, 2));
  expect([code, box, axis]).toEqual(['E_LAYOUT_PLACEMENT', 1, 'inline']);
  expect(thrown(() => column(['auto, 2'], 1, 2)).code).toBe('E_LAYOUT_PLACEMENT');
  const overlap = thrown(() => column(['1, 1', '1 / span 2, 1'], 1, 2));
  expect([overlap.code, overlap.box, overlap.message]).toEqual(['E_LAYOUT_OVERLAP', 1, 'Grid items overlap without an overlay contract']);
  expect(column(['-2, -2'], 3, 4)).toEqual(['3/2+1x1']);
  // Both lines first, then a column alone, then the rest.
  expect(column(['auto, auto', 'auto, 1', '1, 1'], 2, 3)).toEqual(['2/0+1x1', '1/0+1x1', '0/0+1x1']);
});

test('a free cell Chromium passes over is not modeled', () => {
  // Measured in Chromium: the last item goes to row 5, though row 4 is free (Grid §8.5 puts it there).
  const items = ['auto, span 3', 'span 3, auto', 'auto, 3', 'auto, 3'];
  expect(put(items, 3, {dense: true})).toEqual(['0/0+1x3', '1/0+3x1', '1/2+1x1', '2/2+1x1']);
  expect(() => put([...items, 'auto, 2 / span 2'], 3, {dense: true})).toThrow('Chromium passes over a free cell (row 4, column 2)');
  // By columns: the axes swapped.
  const swapped = items.map(item => item.split(', ').reverse().join(', '));
  expect(() => put([...swapped, '2 / span 2, auto'], 6, {dense: true, columnFlow: true, explicitRows: 3})).toThrow('Chromium passes over a free cell (row 2, column 4)');
});

test('expandTracks: repeat() nested and bounded', () => {
  expect(expandTracks('10px repeat(2, auto minmax(0, 1fr)) 20px')).toEqual(['10px', 'auto', 'minmax(0, 1fr)', 'auto', 'minmax(0, 1fr)', '20px']);
  expect(expandTracks('repeat(2, repeat(2, 1px) 2px)')).toEqual(['1px', '1px', '2px', '1px', '1px', '2px']);
  expect(expandTracks('repeat(64, 1px)').length).toBe(64);
  expect(expandTracks(Array(64).fill('1px').join(' ')).length).toBe(64);
  expect(expandTracks('repeat(32, 1px 2px)').length).toBe(64);
  expect(expandTracks('1px repeat(63, 1px)').length).toBe(64);
  for (const text of ['repeat(65, 1px)', '1px repeat(64, 1px)', 'repeat(33, 1px 2px)']) expect(() => expandTracks(text), text).toThrow('Grid repeat exceeds 64 tracks');
  expect(() => expandTracks(Array(65).fill('1px').join(' '))).toThrow('Grid track limit exceeded');
  for (const text of ['repeat(0, 1px)', 'repeat(auto-fill, 1px)', 'repeat(100, 1px)', 'repeat(2)', 'repeat(2, 1px, 2px)', 'repeat(1.5, 1px)', 'repeat(x2, 1px)']) expect(() => expandTracks(text), text).toThrow('Use a bounded integer grid repeat');
  const nested = (depth: number) => 'repeat(1, '.repeat(depth) + '1px' + ')'.repeat(depth);
  expect(expandTracks(nested(8))).toEqual(['1px']);
  expect(() => expandTracks(nested(9))).toThrow('Grid repeat nesting limit exceeded');
  // Text around a repeat() is not one.
  for (const text of ['xrepeat(2, 1px)', 'repeat(2, 1px)x']) expect(expandTracks(text)).toEqual([text]);
});

test('tracks: what each track text says', () => {
  const one = (token: string, automatic = false) => { const list = tracks(token, automatic); expect(list.length).toBe(1); return list[0]; };
  expect(tracks('10px 2.25px')).toEqual([{fixed: q(10)}, {fixed: q('2.25')}]);
  expect(one('auto', true)).toEqual({auto: true});
  expect(() => one('auto')).toThrow('Unsupported CSS pixel length: auto');
  expect(one('minmax(0, 1fr)')).toEqual({weight: q(1)});
  expect(one('minmax( 0px , 12.25fr )')).toEqual({weight: q('12.25')});
  expect(one('minmax(100px, 2fr)')).toEqual({weight: q(2), min: q(100)});
  expect(one('minmax(12.25px, 11.75fr)')).toEqual({weight: q('11.75'), min: q('12.25')});
  expect(one('minmax(min(100.25px, 100%), 1fr)')).toEqual({weight: q(1), min: q('100.25'), minCap: true});
  expect(one('minmax( min( 100px , 100% ) , 1fr )')).toEqual({weight: q(1), min: q(100), minCap: true});
  expect(one('minmax(10px, 20px)')).toEqual({content: {base: q(10), limit: q(20), stretch: false}});
  expect(one('minmax(0, 20.25px)')).toEqual({content: {base: q(0), limit: q('20.25'), stretch: false}});
  expect(one('minmax( 11.25px , 11.25px )')).toEqual({content: {base: q('11.25'), limit: q('11.25'), stretch: false}});
  expect(one('minmax(30px, 20px)')).toEqual({fixed: q(30)});
  // Only a zero needs no unit.
  expect(() => one('minmax(10, 20px)')).toThrow('Unsupported CSS pixel length');
  // Rows: a bare fr track is at least its items.
  for (const token of ['2fr', 'minmax(auto, 2fr)', 'minmax( auto , 2fr )']) { expect(one(token, true)).toEqual({weight: q(2), autoMin: true}); expect(() => one(token)).toThrow('Unsupported CSS pixel length'); }
  expect(one('11.75fr', true)).toEqual({weight: q('11.75'), autoMin: true});
  expect(one('minmax(auto, 11.75fr)', true)).toEqual({weight: q('11.75'), autoMin: true});
  for (const token of ['minmax(0, 0fr)', 'minmax(10px, 0fr)', '0fr']) expect(() => one(token, true), token).toThrow('Grid fr weight must be positive');
  // The engine's own tokens.
  expect(one('-isle-content(11.25,20.25,1)')).toEqual({content: {base: q('11.25'), limit: q('20.25'), stretch: true}});
  expect(one('-isle-content(10,20,0)')).toEqual({content: {base: q(10), limit: q(20), stretch: false}});
  expect(one('-isle-auto-table(11.25,20.25)')).toEqual({autoTable: {min: q('11.25'), max: q('20.25')}});
  expect(one('-isle-auto-table-fixed(11.25,20.25)')).toEqual({autoTable: {min: q('11.25'), max: q('20.25'), fixed: true}});
  expect(one('-isle-auto-table-percent(11.25,20.25,33.25)')).toEqual({autoTable: {min: q('11.25'), max: q('20.25'), percent: q('33.25')}});
  // Text around a track is not one.
  for (const token of ['minmax(0, 1fr)x', 'xminmax(0, 1fr)', 'minmax(10px, 1fr)x', 'xminmax(10px, 1fr)', 'minmax(1px, 2px)x', 'xminmax(1px, 2px)', '1frx', 'x1fr', 'minmax(auto, 1fr)x', 'xminmax(auto, 1fr)', '-isle-content(1,2,1)x', 'x-isle-content(1,2,1)',
    '-isle-auto-table(1,2)x', 'x-isle-auto-table(1,2)', '-isle-auto-table-fixed(1,2)x', 'x-isle-auto-table-fixed(1,2)', '-isle-auto-table-percent(1,2,3)x', 'x-isle-auto-table-percent(1,2,3)']) expect(() => one(token, true), token).toThrow('Unsupported CSS pixel length');
  expect(tracks('repeat(64, 1px)').length).toBe(64);
  expect(() => tracks('')).toThrow('Use 1..64 explicit supported tracks');
  expect(one('-isle-auto-table(10,20)')).toEqual({autoTable: {min: q(10), max: q(20)}});
  expect(one('-isle-auto-table-fixed(10,20)')).toEqual({autoTable: {min: q(10), max: q(20), fixed: true}});
  expect(one('-isle-auto-table-percent(10,20,30)')).toEqual({autoTable: {min: q(10), max: q(20), percent: q(30)}});
  // Any white space, or none.
  expect(one('minmax(0,1fr)')).toEqual({weight: q(1)});
  expect(one('minmax(10px,1fr)')).toEqual({weight: q(1), min: q(10)});
  expect(one('minmax(min(10px,100%),1fr)')).toEqual({weight: q(1), min: q(10), minCap: true});
  expect(one('minmax(10px,20px)')).toEqual({content: {base: q(10), limit: q(20), stretch: false}});
  expect(one('minmax(auto,1fr)', true)).toEqual({weight: q(1), autoMin: true});
  expect(() => tracks('auto')).toThrow('Unsupported CSS pixel length');
});

test('parseAreas: strings or the | form, each name a rectangle', () => {
  expect(parseAreas('"a a b" "a a ."')).toEqual({rows: 2, columns: 3, areas: new Map([['a', {row: 0, column: 0, rows: 2, columns: 2, cells: 4}], ['b', {row: 0, column: 2, rows: 1, columns: 1, cells: 1}]])});
  expect(parseAreas("' a  b '|c c".split('|')[0])).toEqual(parseAreas('a b'));
  expect(parseAreas('a a|b c')).toEqual(parseAreas('"a a" "b c"'));
  expect(parseAreas('"... a"').areas.has('...')).toBe(false);
  expect(parseAreas('". .a"').areas.has('.a')).toBe(true);
  expect(parseAreas('". a."').areas.has('a.')).toBe(true);
  for (const none of ['none', '', undefined]) expect(parseAreas(none)).toEqual({areas: new Map(), rows: 0, columns: 0});
  const coded = (value: string) => { const {code, message} = thrown(() => parseAreas(value)); expect(code).toBe('U_LAYOUT_CSS'); return message; };
  for (const value of ['"a" x', '""', '"a" ""', 'a||b', "'"]) expect(coded(value), value).toBe(`grid-template-areas: ${value} is not a list of strings`);
  expect(coded('"a b" "c"')).toContain('different column counts');
  // An L, two separate cells, and cells whose count alone looks right.
  for (const value of ['"a a" "a b"', '"a b a"', '"a b" "b a"', '"a" "b" "a"']) expect(coded(value), value).toContain('is not a rectangle');
  expect(coded('"b a" "b b"')).toContain('the area b is not a rectangle');
  expect(parseAreas('". b b"').areas.get('b')).toEqual({row: 0, column: 1, rows: 1, columns: 2, cells: 2});
  // As many cells as its box, elsewhere; and a full box with one more cell outside.
  for (const value of ['". a" "a ."', '"b a" "a a"', '". a a" "a a ."', '"x a" "a y"']) expect(coded(value), value).toContain('the area a is not a rectangle');
});
