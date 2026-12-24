import postcss from 'postcss';
import { q, cmp } from './linear.ts';
import type { Rational } from './linear.ts';
import { chromiumPositions } from './grid-cursor.ts';
import { px } from './lengths.ts';
import type { Style } from './lengths.ts';

export type Track =
  | { fixed: Rational }
  /** N fr: at least `min` (capped by the container's width with minCap), or its items' measured minimum (autoMin). */
  | { weight: Rational; min?: Rational; minCap?: true; autoMin?: true }
  | { auto: true }
  | { content: { base: Rational; limit: Rational; stretch: boolean } }
  | { autoTable: { min: Rational; max: Rational; fixed?: true; percent?: Rational } };
export interface Area { row: number; column: number; rows: number; columns: number; cells: number }
export interface Areas { areas: Map<string, Area>; rows: number; columns: number }
export interface GridItem<Box> { box: Box; style: Style }
/** Lines are counted from 0: the item covers rows row..row + rowSpan - 1 and columns start..start + span - 1. */
export interface PlacedItem<Box> extends GridItem<Box> { start: number; span: number; row: number; rowSpan: number }
export interface PlaceOptions {
  /** The rows of a subgrid's inherited axis, which it cannot add to. */
  rows?: number;
  subgridColumns?: boolean;
  areas?: Areas;
  /** How many rows grid-template-rows lists (negative lines count from their end). */
  explicitRows?: number | undefined;
  dense?: boolean;
  columnFlow?: boolean;
}
/** On one axis: `start` is undefined when the item is auto-placed there. */
interface Placement { start?: number; span: number }
const coded = (message: string, properties: Record<string, unknown>) => Object.assign(new Error(message), properties);

/** The track tokens of a track list with integer repeat() expanded (at most 64). */
export function expandTracks(value: string, depth: number = 0): string[] {
  if(depth>8) throw new Error('Grid repeat nesting limit exceeded');
  const values: string[] = [];
  for(const token of postcss.list.space(value)) {
    if(/^repeat\(/.test(token) && token.endsWith(')')) {
      const args=postcss.list.comma(token.slice(7,-1));
      if(args.length!==2 || !/^[1-9]\d?$/.test(args[0])) throw new Error('Use a bounded integer grid repeat');
      const count=Number(args[0]),inner=expandTracks(args[1],depth+1);
      if(values.length+count*inner.length>64) throw new Error('Grid repeat exceeds 64 tracks');
      for(let i=0;i<count;i++) values.push(...inner);
    } else values.push(token);
    if(values.length>64) throw new Error('Grid track limit exceeded');
  }
  return values;
}
/** @param automatic rows: auto and bare fr tracks are sized from their items. */
export function tracks(value: string, automatic: boolean = false): Track[] {
  const result = expandTracks(value).map((token): Track => {
    if (automatic && token === 'auto') return { auto: true };
    // A content-sized column (internal, from auto / fit-content(): the engine computes its items' contributions):
    // base B, growth limit G, and whether it stretches into leftover space (auto with justify-content: normal).
    const content = token.match(/^-isle-content\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?),([01])\)$/);
    if (content) return { content: { base: q(content[1]), limit: q(content[2]), stretch: content[3] === '1' } };
    // An automatic table column (internal): sized between its min- and max-content widths by the table's width.
    const column = token.match(/^-isle-auto-table\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?)\)$/);
    if (column) return { autoTable: { min: q(column[1]), max: q(column[2]) } };
    const fixedColumn = token.match(/^-isle-auto-table-fixed\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?)\)$/);
    if (fixedColumn) return { autoTable: { min: q(fixedColumn[1]), max: q(fixedColumn[2]), fixed: true } };
    // A percentage column (min, max, percentage of the assignable width).
    const percentColumn = token.match(/^-isle-auto-table-percent\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)\)$/);
    if (percentColumn) return { autoTable: { min: q(percentColumn[1]), max: q(percentColumn[2]), percent: q(percentColumn[3]) } };
    // minmax(Lpx, Nfr): at least L, else its share of the free space; minmax(min(Lpx, 100%), Nfr) caps L at the
    // container's width (the responsive-grid idiom).
    const floored = token.match(/^minmax\(\s*(?:(\d+(?:\.\d+)?)px|min\(\s*(\d+(?:\.\d+)?)px\s*,\s*100%\s*\))\s*,\s*(\d+(?:\.\d+)?)fr\s*\)$/);
    if (floored && cmp(q(floored[1] ?? floored[2]), q(0)) > 0) {
      const weight = q(floored[3]);
      if (cmp(weight, q(0)) <= 0) throw new Error('Grid fr weight must be positive');
      return { weight, min: q(floored[1] ?? floored[2]), ...(floored[2] ? { minCap: true } : {}) };
    }
    // minmax(Apx, Bpx) with A ≤ B: base A, growth limit B, grown by the free space (Grid §12.6, maximize tracks) before
    // fr tracks take the rest; it does not stretch past B. The same track as a content column with fixed bounds.
    const bounded = token.match(/^minmax\(\s*(\d+(?:\.\d+)?)(?:px)?\s*,\s*(\d+(?:\.\d+)?)px\s*\)$/);
    if (bounded && (bounded[1] === '0' || /px\s*,/.test(token))) {
      const base = q(bounded[1]), limit = q(bounded[2]);
      if (cmp(base, limit) > 0) return { fixed: base };
      return { content: { base, limit, stretch: false } };
    }
    // A bare Nfr row (minmax(auto, Nfr)): its minimum is its items' measured minimum contribution (rows only; the
    // engine rewrites bare fr columns before they get here).
    const bareFr = automatic && (token.match(/^(\d+(?:\.\d+)?)fr$/) ?? token.match(/^minmax\(\s*auto\s*,\s*(\d+(?:\.\d+)?)fr\s*\)$/));
    if (bareFr) { const weight = q(bareFr[1]); if (cmp(weight, q(0)) <= 0) throw new Error('Grid fr weight must be positive'); return { weight, autoMin: true }; }
    const flexible = token.match(/^minmax\(\s*0(?:px)?\s*,\s*(\d+(?:\.\d+)?)fr\s*\)$/);
    if (!flexible) return { fixed: px(token) };
    const weight = q(flexible[1]);
    if (cmp(weight, q(0)) <= 0) throw new Error('Grid fr weight must be positive');
    return { weight };
  });
  if (!result.length) throw new Error('Use 1..64 explicit supported tracks');
  return result;
}
/** grid-template-areas (rows joined by |, cells by spaces) → Map name → {row, column, rows, columns}; '.' is empty. */
export function parseAreas(value: string | undefined): Areas {
  if (!value || value === 'none') return { areas: new Map(), rows: 0, columns: 0 };
  const strings = /["']/.test(value) ? [...value.matchAll(/"([^"]*)"|'([^']*)'/g)].map(m => (m[1] ?? m[2]).trim()) : value.split('|');
  if (!strings.length || strings.some(row => !row) || (/["']/.test(value) && value.replace(/"[^"]*"|'[^']*'/g, '').trim())) throw coded(`grid-template-areas: ${value} is not a list of strings`, { code: 'U_LAYOUT_CSS' });
  const grid = strings.map(row => row.split(/\s+/).map(cell => /^\.+$/.test(cell) ? null : cell));
  const columns = grid[0].length;
  if (grid.some(row => row.length !== columns)) throw coded('grid-template-areas rows have different column counts (the declaration is invalid)', { code: 'U_LAYOUT_CSS' });
  const areas = new Map<string, Area>();
  grid.forEach((row, r) => row.forEach((name, c) => {
    if (!name) return;
    const a = areas.get(name);
    if (!a) areas.set(name, { row: r, column: c, rows: 1, columns: 1, cells: 1 });
    else { a.rows = Math.max(a.rows, r - a.row + 1); a.columns = Math.max(a.columns, c - a.column + 1); a.cells++; }
  }));
  for (const [name, a] of areas) {
    const rect = a.rows * a.columns === a.cells && grid.slice(a.row, a.row + a.rows).every(row => row.slice(a.column, a.column + a.columns).every(cell => cell === name));
    if (!rect) throw coded(`grid-template-areas: the area ${name} is not a rectangle (the declaration is invalid)`, { code: 'U_LAYOUT_CSS' });
  }
  return { areas, rows: grid.length, columns };
}

function placement(value: string, axis: 'row' | 'column', areas: Areas | undefined, lines?: number): Placement {
  if (value === 'auto') return { span: 1 };
  // A bare name in grid-row / grid-column is the named area's lines (name-start / name-end).
  if (/^-?[A-Za-z_][\w-]*$/.test(String(value)) && !/^span$/i.test(value)) value = `area:${value}`;
  if (String(value).startsWith('area:')) {
    const a = areas?.areas.get(value.slice(5));
    if (!a) throw coded(`grid-${axis}: ${value.slice(5)} names no area of the parent's grid-template-areas (Chromium places it on implicit lines)`, { code: 'U_LAYOUT_CSS', unknownArea: value.slice(5) });
    return axis === 'column' ? { start: a.column, span: a.columns } : { start: a.row, span: a.rows };
  }
  const automatic = value.match(/^span\s+([1-9]\d*)$/);
  if (automatic) return { span: Number(automatic[1]) };
  // A negative line counts from the end of the explicit grid (-1 is its last line: 1 / -1 spans every explicit
  // column), known for columns (lines = columns + 1) and for rows where grid-template-rows lists them.
  const line = (text: string) => { if (!text.startsWith('-')) return Number(text); const k = lines ? lines + 1 + Number(text) : 0; return k >= 1 ? k : null; };
  const m = value.match(/^(-?[1-9]\d*)(?:\s*\/\s*(?:span\s+([1-9]\d*)|(-?[1-9]\d*)))?$/);
  if (!m || line(m[1]) === null || (m[3] && line(m[3]) === null)) throw new Error(`Use numeric grid-${axis}, start / end, or start / span N`);
  const start = line(m[1])! - 1, span = m[2] ? Number(m[2]) : m[3] ? line(m[3])! - start - 1 : 1;
  if (m[3] && span < 1) throw new Error(`grid-${axis}: ${value} ends at or before its start (the lines swap, which is not modeled)`);
  return { start, span };
}
/** The items as placed, unless Chromium puts one elsewhere than Grid §8.5 does (grid-cursor.ts). */
function agreed<Box>(items: readonly (GridItem<Box> & { column: Placement; line: Placement })[], placed: PlacedItem<Box>[], minorCount: number, { dense, columnFlow }: { dense: boolean; columnFlow: boolean }): PlacedItem<Box>[] {
  const positions = chromiumPositions(items.map(({ column, line }) => {
    const [major, minor] = columnFlow ? [column, line] : [line, column];
    return { major: major.start, minor: minor.start, majorSpan: major.span, minorSpan: minor.span };
  }), minorCount, dense);
  placed.forEach((item, i) => {
    const { major, minor } = positions[i], [row, start] = columnFlow ? [minor, major] : [major, minor];
    if (item.row !== row || item.start !== start) throw new Error(`Chromium passes over a free cell (row ${item.row + 1}, column ${item.start + 1}) that Grid §8.5 puts an item in; give the item a row and a column`);
  });
  return placed;
}
export function place<Box>(children: readonly GridItem<Box>[], columns: number, { rows, subgridColumns = false, areas, explicitRows, dense = false, columnFlow = false }: PlaceOptions = {}): PlacedItem<Box>[] {
  // Areas wider than the explicit columns create implicit columns, which are not modeled.
  if (areas && areas.columns > columns) throw coded(`grid-template-areas has ${areas.columns} columns but grid-template-columns ${columns}: the extra columns are implicit`, { code: 'U_LAYOUT_CSS' });
  // grid-auto-flow: column (or column dense) with the rows listed: Grid §8.5 with the axes swapped. Items with both
  // lines first, then items locked to a column (each from that column's cursor), then the rest in column-major order
  // (a row given to an auto-column item moves the cursor; dense restarts each search at the grid's start). Items
  // that would need implicit columns, or rows past the listed ones, are not modeled.
  if (columnFlow) {
    if (!explicitRows) throw new Error('grid-auto-flow: column needs grid-template-rows to list the rows');
    // (Nothing is placed past the listed rows and the columns, so each search below ends there at the latest.)
    const flow = children.map(item => ({ ...item, column: placement(item.style['grid-column'], 'column', areas, columns + 1), line: placement(item.style['grid-row'], 'row', areas, explicitRows + 1) }))
      .toSorted((a, b) => { const step = (x: typeof a) => x.line.start !== undefined && x.column.start !== undefined ? 0 : x.column.start !== undefined ? 1 : 2; return step(a) - step(b); });
    const occupied = new Set<string>(), placed: PlacedItem<Box>[] = [], columnCursor = new Map<number, number>();
    const free = (row: number, rowSpan: number, start: number, span: number) => { for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) if (occupied.has(`${r}:${c}`)) return false; return true; };
    const implicit = (): never => { throw new Error('grid-auto-flow: column would make an implicit column or row here, which is not modeled'); };
    let cc = 0, cr = 0;
    for (const { box, style, column: { start: column, span }, line: { start: line, span: rowSpan } } of flow) {
      if ((column ?? 0) + span > columns) throw coded('Child placement is outside the explicit columns', { code: 'E_LAYOUT_PLACEMENT', box, axis: 'inline' });
      if ((line ?? 0) + rowSpan > explicitRows) implicit();
      let row: number, start: number;
      if (column !== undefined && line !== undefined) {
        row = line; start = column;
        if (!free(row, rowSpan, start, span)) throw coded('Grid items overlap without an overlay contract', { code: 'E_LAYOUT_OVERLAP', box });
      } else if (column !== undefined) {
        start = column; row = dense ? 0 : (columnCursor.get(column) ?? 0);
        while (!free(row, rowSpan, start, span)) row++;
        if (row + rowSpan > explicitRows) implicit();
        columnCursor.set(column, row + rowSpan);
      } else {
        if (dense) { cc = 0; cr = 0; }
        if (line !== undefined) {
          row = line; start = cc;
          if (line < cr) start++;
          while (!free(row, rowSpan, start, span)) start++;
        } else {
          row = cr; start = cc;
          for (;;) {
            if (row + rowSpan > explicitRows) { row = 0; start++; }
            if (free(row, rowSpan, start, span)) break;
            row++;
          }
        }
        if (start + span > columns) implicit();
        cc = start; cr = row + rowSpan;
      }
      for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) occupied.add(`${r}:${c}`);
      placed.push({ box, style, start, span, row, rowSpan });
    }
    return agreed(flow, placed, explicitRows, { dense, columnFlow });
  }
  const occupied = new Set<string>(), result: PlacedItem<Box>[] = [];
  let cursor = 0;
  const violation = (code: string, message: string, box: Box, axis?: 'inline' | 'block'): never => { throw coded(message, { code, box, axis }); };
  const ordered = children.map(item => ({ ...item, column: placement(item.style['grid-column'], 'column', areas, columns + 1), line: placement(item.style['grid-row'], 'row', areas, explicitRows ? explicitRows + 1 : undefined) }))
    // Grid §8.5: items with both lines definite first, then items locked to a row, then the rest (stable: document
    // order within each step).
    .toSorted((a, b) => { const step = (x: typeof a) => x.line.start !== undefined && x.column.start !== undefined ? 0 : x.line.start !== undefined ? 1 : 2; return step(a) - step(b); });
  // Step 2's per-row cursor: an item locked to a row starts past the items this step placed earlier in that row (dense:
  // from the row's start, so it fills a hole before them).
  const rowCursor = new Map<number, number>();
  for (const { box, style, column: columnPlacement, line } of ordered) {
    const column = columnPlacement.start, span = columnPlacement.span, rowSpan = line.span;
    if ((column ?? 0) + span > columns) violation(subgridColumns ? 'E_LAYOUT_SUBGRID_PLACEMENT' : 'E_LAYOUT_PLACEMENT', 'Child placement is outside the explicit columns', box, 'inline');
    if ((line.start ?? 0) + rowSpan > 2048) throw new Error('Use grid rows within 1..2048');
    // dense (grid-auto-flow: row dense): each auto-placed item is searched for from the start of the grid, so it fills
    // the first hole it fits (Grid §8.5 step 4, dense).
    if (dense) cursor = 0;
    let row = line.start === undefined ? Math.floor(cursor / columns) : line.start;
    let start = column ?? (line.start !== undefined ? (dense ? 0 : rowCursor.get(line.start) ?? 0) : cursor % columns);
    if (line.start !== undefined && column === undefined) {
      // The earliest column at or past the row's cursor where it fits; past the explicit columns Chromium adds an
      // implicit column, which is not modeled.
      const fits = () => { for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) if (occupied.has(`${r}:${c}`)) return false; return true; };
      while (!fits()) start++;
      if (start + span > columns) throw new Error(`An item locked to grid row ${line.start + 1} does not fit in the explicit columns there (it would make an implicit column)`);
      for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) occupied.add(`${r}:${c}`);
      rowCursor.set(line.start, start + span);
      result.push({ box, style, start, span, row, rowSpan });
      continue;
    }
    if (start + span > columns) { start = 0; row++; }
    const busy = () => {
      for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) if (occupied.has(`${r}:${c}`)) return true;
      return false;
    };
    if (column === undefined) while (busy()) { start++; if (start + span > columns) { start = 0; row++; } }
    else if (line.start === undefined) { if (start < cursor % columns) row++; while (busy()) row++; }
    else if (busy()) violation('E_LAYOUT_OVERLAP', 'Grid items overlap without an overlay contract', box);
    if (rows !== undefined && row + rowSpan > rows) violation('E_LAYOUT_SUBGRID_PLACEMENT', 'Subgrid cannot create implicit rows or clamp items beyond its inherited rows', box, 'block');
    if (row + rowSpan > 2048) throw new Error('Grid row limit exceeded');
    for (let r = row; r < row + rowSpan; r++) for (let c = start; c < start + span; c++) occupied.add(`${r}:${c}`);
    if (line.start === undefined) cursor = row * columns + start + span;
    result.push({ box, style, start, span, row, rowSpan });
  }
  return agreed(ordered, result, columns, { dense, columnFlow });
}
