// Typed layout values over nested L1 (docs/adr/0026-typed-layout-values.md). A value means what the Lean definition
// (models/lean/L1/Nest.lean) says its configuration means; `toConfig` gives that configuration, and models/layout/nest.mjs
// lowers it to CSS and HTML. The types refuse what L1 cannot decide, so a value that type-checks is inside L1 except for
// the checks below that need numbers (grid lines inside the tracks, non-negative sizes), which `toConfig` throws on.

export type Px = number;
export interface Fr { readonly fr: number }
export const fr = (factor: number): Fr => ({ fr: factor });
export type Track = Px | Fr;
/** A row: a length, or 'auto', as tall as the items placed in it alone (docs/adr/0027-auto-rows.md). */
export type Row = Px | 'auto';

type Sides = readonly [Px, Px, Px, Px];
/** An item's margin, padding and border (top, right, bottom, left) and box-sizing. */
export interface Frame {
  readonly margin?: Sides;
  readonly padding?: Sides;
  readonly border?: Sides;
  readonly boxSizing?: 'content-box' | 'border-box';
}

// An item sized by its content is outside L1, so an `auto` size goes only with stretch.
type Inline = { readonly justify?: 'stretch'; readonly width?: Px | 'auto' } | { readonly justify: 'start' | 'center' | 'end'; readonly width: Px };
type Block = { readonly align?: 'stretch'; readonly height?: Px | 'auto' } | { readonly align: 'start' | 'center' | 'end'; readonly height: Px };
type Cross = { readonly align?: 'stretch'; readonly height?: Px | 'auto' } | { readonly align: 'flex-start' | 'center' | 'flex-end'; readonly height: Px };

/** Grid lines `[a, b]`, 1-based, `a < b`. */
export type Lines = readonly [number, number];
export type CellProps = { readonly column: Lines; readonly row: Lines } & Inline & Block & Frame;
export type ItemProps = {
  readonly basis: Px;
  readonly grow?: number;
  readonly shrink?: number;
  readonly min?: Px;
  readonly max?: Px;
} & Cross & Frame;

export interface Font { readonly family: string; readonly size: Px; readonly lineHeight: Px; readonly weight?: number }
/**
 * What a slot's text may be, for veriss to check over every viewport width (docs/layout-checking.md, "フォントから導出する
 * テキスト寸法"): a fixed string, or any string of at most `maxLength` of `characters`. `wrap` is how it may lay out:
 * 'one-line' (wraps in CSS but must fit one line), 'nowrap' (white-space: nowrap), 'normal' or 'anywhere' (wraps).
 */
export type Text = { readonly font: Font; readonly wrap?: 'one-line' | 'nowrap' | 'normal' | 'anywhere' }
  & ({ readonly content: string } | { readonly characters: string; readonly maxLength: number });
/** Where a leaf item takes content (render.ts). L1 sizes never depend on it, except in the case `Item` describes. */
export interface Slot { readonly kind: 'slot'; readonly name: string; readonly text?: Text }
export const slot = (name: string, text?: Text): Slot => ({ kind: 'slot', name, ...(text ? { text } : {}) });
/** What an item holds: another container, or a slot for content. */
export type Inner = Container | Slot;

/** A grid item. Only `grid` takes it: a flex item's properties mean nothing in a grid. */
export interface Cell { readonly kind: 'cell'; readonly props: CellProps; readonly child?: Inner }
/**
 * A flex item. `Fit` says how its height is decided: 'fixed' (written), 'leaf' (auto, empty) or 'nested' (auto, with a
 * child or a slot). A wrapping container sizes a line by an auto-height item's content, so it takes no 'nested' item.
 */
export interface Item<Fit extends 'fixed' | 'leaf' | 'nested' = 'fixed' | 'leaf' | 'nested'> {
  readonly kind: 'item';
  readonly fit: Fit;
  readonly props: ItemProps;
  readonly child?: Inner;
}

export interface GridProps {
  readonly columns: readonly Track[];
  readonly rows: readonly Row[];
  readonly columnGap?: Px;
  readonly rowGap?: Px;
}
/** A flex row. It has no height of its own: a nested one takes its item's, a root one is given to `toConfig`. */
export interface FlexProps {
  readonly gap?: Px;
  readonly justify?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly';
  readonly alignItems?: 'stretch' | 'flex-start' | 'center' | 'flex-end';
}
export interface WrapProps extends FlexProps {
  readonly wrap: true;
  readonly alignContent?: 'stretch' | 'flex-start';
}

export interface Grid { readonly kind: 'grid'; readonly props: GridProps; readonly cells: readonly Cell[] }
export interface Flex { readonly kind: 'flex'; readonly props: FlexProps | WrapProps; readonly items: readonly Item[] }
export type Container = Grid | Flex;

export const cell = (props: CellProps, child?: Inner): Cell => ({ kind: 'cell', props, ...(child ? { child } : {}) });

export function item(props: ItemProps & { readonly height: Px }, child?: Inner): Item<'fixed'>;
export function item(props: ItemProps, child: Inner): Item<'nested'>;
export function item(props: ItemProps): Item<'leaf'>;
export function item(props: ItemProps, child?: Inner): Item {
  const fixed = typeof props.height === 'number';
  return { kind: 'item', fit: fixed ? 'fixed' : child ? 'nested' : 'leaf', props, ...(child ? { child } : {}) };
}

export const grid = (props: GridProps, cells: readonly Cell[]): Grid => ({ kind: 'grid', props, cells });

export function flex(props: WrapProps, items: readonly Item<'fixed' | 'leaf'>[]): Flex;
export function flex(props: FlexProps, items: readonly Item[]): Flex;
export function flex(props: FlexProps | WrapProps, items: readonly Item[]): Flex {
  return { kind: 'flex', props, items };
}

/** The configuration of nested L1 (models/layout/nest.mjs, the Lean oracle's input). A root flex row needs a height. */
export function toConfig(root: Grid): object;
export function toConfig(root: Flex, size: { readonly height: Px }): object;
export function toConfig(root: Container, size?: { readonly height: Px }): object {
  return config(root, size?.height);
}

const nonneg = (what: string, v: number | undefined) => {
  if (v !== undefined && !(v >= 0)) throw new RangeError(`${what} must be a length of 0 or more, not ${v}`);
};

function frame(f: Frame) {
  for (const key of ['margin', 'padding', 'border'] as const) f[key]?.forEach(v => nonneg(key, v));
  return {
    ...(f.margin ? { margin: [...f.margin] } : {}),
    ...(f.padding ? { padding: [...f.padding] } : {}),
    ...(f.border ? { border: [...f.border] } : {}),
    ...(f.boxSizing ? { boxSizing: f.boxSizing } : {}),
  };
}

function lines(what: string, [a, b]: Lines, tracks: number) {
  if (!(Number.isInteger(a) && Number.isInteger(b) && 1 <= a && a < b && b <= tracks + 1)) {
    throw new RangeError(`${what} ${a} / ${b} is not between the lines 1 and ${tracks + 1}`);
  }
  return [a, b];
}

// A slot's content height, where its text contract keeps it on one line: its line height. Other slots have none.
const oneLine = (x: Slot) => x.text && (x.text.wrap === 'one-line' || x.text.wrap === 'nowrap') ? x.text.font.lineHeight : undefined;
const written = (h: Px | 'auto' | undefined) => typeof h === 'number';

/** Why the content height of what an item holds is not known (Nest.lean's Node.height), or undefined where it is. */
function unknownHeight(x: Inner | undefined): string | undefined {
  if (!x) return undefined;
  if (x.kind === 'slot') return oneLine(x) === undefined ? `slot ${JSON.stringify(x.name)} has no one-line text contract` : undefined;
  if (x.kind === 'flex') {
    if ('wrap' in x.props && x.props.wrap) return 'a wrapping flex row is as tall as its lines, which follow the width';
    return x.items.map(it => written(it.props.height) ? wrapping(it.child) : unknownHeight(it.child)).find(Boolean);
  }
  const auto = x.props.rows.map(r => r === 'auto');
  return x.cells.map(q => auto[q.props.row[0] - 1] && !written(q.props.height) ? unknownHeight(q.child) : wrapping(q.child)).find(Boolean);
}
/** Where a written height shields the content, Lean still needs a height of every container below: a wrapping one has none. */
function wrapping(x: Inner | undefined): string | undefined {
  if (!x || x.kind === 'slot') return undefined;
  if (x.kind === 'flex' && 'wrap' in x.props && x.props.wrap) return 'a wrapping flex row is as tall as its lines, which follow the width';
  return (x.kind === 'grid' ? x.cells : x.items).map(it => wrapping(it.child)).find(Boolean);
}

function config(c: Container, height?: Px): object {
  const child = (x: Cell | Item) => (!x.child ? {}
    : x.child.kind !== 'slot' ? { child: config(x.child) }
    : oneLine(x.child) !== undefined ? { content: { height: oneLine(x.child) } } : {});
  if (c.kind === 'grid') {
    const p = c.props;
    p.rows.forEach(v => nonneg('a row', v === 'auto' ? undefined : v));
    const auto = p.rows.flatMap((r, i) => (r === 'auto' ? [i + 1] : []));
    if (auto.length) {
      // An auto row is sized by the content heights of every item of the grid (Nest.lean's resolveRows over Node.heights).
      for (const { props: q, child: x } of c.cells) {
        const [a, b] = lines('row', q.row, p.rows.length);
        const inAuto = auto.filter(r => a <= r && r < b);
        if (inAuto.length && b - a > 1) throw new RangeError(`auto row ${inAuto[0]}: a cell spans rows ${a} / ${b}, so no single row takes its height`);
        const why = inAuto.length && !written(q.height) ? unknownHeight(x) : wrapping(x);
        if (why) throw new RangeError(`auto row ${inAuto[0] ?? auto[0]}: ${why}`);
      }
    }
    return {
      display: 'grid',
      columns: p.columns.map(t => (typeof t === 'number' ? (nonneg('a column', t), { px: t }) : { fr: t.fr })),
      rows: p.rows.map(r => (r === 'auto' ? { auto: true } : { px: r })),
      columnGap: p.columnGap ?? 0,
      rowGap: p.rowGap ?? 0,
      items: c.cells.map(({ props: q, ...x }) => {
        nonneg('width', typeof q.width === 'number' ? q.width : undefined);
        nonneg('height', typeof q.height === 'number' ? q.height : undefined);
        return {
          column: lines('column', q.column, p.columns.length),
          row: lines('row', q.row, p.rows.length),
          justify: q.justify ?? 'stretch',
          align: q.align ?? 'stretch',
          width: q.width ?? 'auto',
          height: q.height ?? 'auto',
          ...frame(q),
          ...child(x as Cell),
        };
      }),
    };
  }
  const p = c.props;
  const wrap = 'wrap' in p && p.wrap;
  return {
    display: 'flex',
    ...(height !== undefined ? { height } : {}),
    gap: p.gap ?? 0,
    justify: p.justify ?? 'flex-start',
    alignItems: p.alignItems ?? 'stretch',
    ...(wrap ? { wrap: 'wrap', alignContent: p.alignContent ?? 'stretch' } : {}),
    items: c.items.map(({ props: q, ...x }) => {
      for (const key of ['basis', 'min', 'max', 'grow', 'shrink'] as const) nonneg(key, q[key]);
      nonneg('height', typeof q.height === 'number' ? q.height : undefined);
      return {
        basis: q.basis,
        grow: q.grow ?? 0,
        shrink: q.shrink ?? 1,
        min: q.min ?? 0,
        ...(q.max !== undefined ? { max: q.max } : {}),
        ...(q.align ? { align: q.align } : {}),
        height: q.height ?? 'auto',
        ...frame(q),
        ...child(x as Item),
      };
    }),
  };
}
