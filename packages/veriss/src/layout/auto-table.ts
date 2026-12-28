// Automatic table layout: distributing the assignable width S (the table's width less its border, padding and
// border-spacing) to columns, as CSS Tables 3 §3.10 ("width distribution") describes and Chromium implements it
// (third_party/blink/renderer/core/layout/table/table_layout_utils.cc, DistributeInlineSizeToComputedInlineSizeAuto).
// Firefox measured equal; WebKit too, except where auto columns share the room between their min- and max-content.
//
// A column is { min, max, fixed?, percent? } (exact rationals, border-box widths including the cell padding and
// border): min/max are its cells' widest min-/max-content widths, fixed a px width (its max), percent a percentage
// (0–100) of S. The result is a list of pieces over S, each [from, to) with every column's width affine in S
// ({ a, b }: a·S + b), or { unknown } where no affine form exists.
//
// The guesses (sums of column widths) the browser compares S with, in order:
//   g0  every column at its minimum
//   g1  percent columns at P = max(min, percent·S), the others at their minimum
//   g2  g1 with the px columns at their px
//   g3  g2 with the auto columns at their max-content
// S ≤ g0: every column at its minimum (the table overflows). gk−1 < S ≤ gk: the columns that change between the two
// guesses grow from the earlier guess by their share of the difference. S > g3: the auto columns (else the px
// columns, else the percent columns) share the rest in proportion to their max (resp. px, percentage).
// Between g0 and g1 a percent column's share of the difference is (P − min) / Σ(P − min): affine in S only when the
// growing columns' min / percent are equal (or one column grows); otherwise the piece is Unknown.
import { q, add, sub, mul, div, cmp, least, greatest } from './linear.ts';
import type { Affine, Rational } from './linear.ts';

export interface AutoColumn { min: Rational; max: Rational; fixed?: Rational; percent?: Rational }
/** The column widths over [from, to) of S (null: no bound), or why they are not affine there. */
export type AutoTablePiece = { from: Rational | null; to: Rational | null } & Widths;
/** shared: the auto columns grow between their min and max (WebKit shares that room in another way). */
type Widths = { values: Affine[]; shared?: boolean; unknown?: undefined } | { unknown: string; values?: undefined; shared?: undefined };

/** Whether browsers share the room between the min and max of the auto columns in different ways: Chromium and Firefox by
 * max − min, WebKit by max (measured). The same with one column that grows, or with minima in one proportion to the maxima. */
export function autoSharesDiffer(columns: readonly AutoColumn[]): boolean {
  const growing = columns.filter(c => !c.fixed && !c.percent && cmp(c.max, c.min) > 0);
  return growing.some(c => cmp(mul(c.min, growing[0].max), mul(growing[0].min, c.max)) !== 0);
}

const zero = q(0), one = q(1), hundred = q(100);
const total = (list: Rational[]): Rational => list.reduce(add, zero);
const line = (a: Rational, b: Rational): Affine => ({ a, b });
// Chromium keeps these estimates in LayoutUnit (1/64 px), truncating.
const floor64 = (x: Rational): Rational => div({ n: x.n * 64n / x.d, d: 1n }, q(64));

/** Percentages clamped in column order so the sum stays at most 100% (Chromium: max(0, 100% − earlier columns)). One left
 * at 0% is null too, but is not an auto column: Chromium keeps it at its minimum (the engine makes it Unknown). */
export function clampPercents(percents: readonly (Rational | null | undefined)[]): (Rational | null)[] {
  let room = hundred;
  return percents.map(p => {
    if (!p) return null;
    const kept = least(p, room);
    room = sub(room, kept);
    return cmp(kept, zero) > 0 ? kept : null;
  });
}

/** The max-content width of the column grid for a shrink-to-fit table, or null when the percentages leave it unbounded. */
export function autoTableMaxContent(columns: readonly AutoColumn[]): Rational | null {
  const tops = columns.map(c => c.fixed ?? c.max), others = total(tops.filter((_, i) => !columns[i].percent));
  const room = sub(hundred, total(columns.map(c => c.percent ?? zero)));
  // As wide as a percent column needs for its maximum to be its share, and the others for theirs to be the rest.
  let max = greatest(total(tops), total(columns.map(c => c.min)));
  columns.forEach((c, i) => { if (c.percent) max = greatest(max, floor64(div(mul(hundred, tops[i]), c.percent))); });
  if (cmp(others, zero) === 0) return max;
  return cmp(room, zero) > 0 ? greatest(max, floor64(div(mul(hundred, others), room))) : null;
}

/** The column widths as functions of the assignable width S, from the least S up. */
export function autoTableColumns(columns: readonly AutoColumn[]): AutoTablePiece[] {
  const idx = [...columns.keys()];
  const shares = columns.map(c => div(c.percent ?? zero, hundred));
  const pcts = idx.filter(i => columns[i].percent), fixed = idx.filter(i => !columns[i].percent && columns[i].fixed), autos = idx.filter(i => !columns[i].percent && !columns[i].fixed);
  const min = (i: number) => columns[i].min, top = (i: number) => columns[i].fixed ?? columns[i].max;
  const spread = (list: number[]) => total(list.map(i => sub(top(i), min(i))));
  const g0 = total(idx.map(min));
  // Where a percent column's share reaches its minimum: below it holds the minimum (P = min), above it is percent·S.
  const thresholds = pcts.map(i => div(min(i), shares[i]));
  // In an interval where the set of percent columns above their minimum is fixed, each guess is a·S + b.
  const guesses = (above: ReadonlySet<number>) => {
    const a = total([...above].map(i => shares[i]));
    const b1 = total(idx.filter(i => !above.has(i)).map(min));
    const b2 = add(b1, spread(fixed));
    const b3 = add(b2, spread(autos));
    return { a, b: [b1, b2, b3] };
  };
  const aboveAt = (s: Rational) => new Set(pcts.filter(i => cmp(mul(shares[i], s), min(i)) > 0));
  // Breakpoints: the thresholds, g0, and where S meets each guess inside each interval of the thresholds.
  const sorted = (list: Rational[]) => [...new Map(list.map(x => [`${x.n}/${x.d}`, x])).values()].sort(cmp);
  const sampleIn = (lo: Rational | null, hi: Rational | null): Rational => lo && hi ? div(add(lo, hi), q(2)) : lo ? add(lo, one) : sub(hi!, one); // (never both null: g0 is a breakpoint)
  const intervals = (cuts: Rational[]) => [null, ...cuts].map((from, i) => ({ from, to: cuts[i] ?? null }));
  const base = sorted([...thresholds, g0]);
  const points = [...base];
  for (const { from, to } of intervals(base)) {
    const { a, b } = guesses(aboveAt(sampleIn(from, to)));
    if (cmp(a, one) === 0) continue; // S ≤ a·S + b everywhere: one phase.
    for (const bk of b) points.push(div(bk, sub(one, a))); // (One outside the interval cuts nothing: its sides are merged below.)
  }
  const pieces = intervals(sorted(points)).map(({ from, to }): AutoTablePiece => ({ from, to, ...distribute(sampleIn(from, to)) }));
  // Merge neighbours with the same result (fewer regions for the engine).
  const same = (x: Widths, y: Widths) => x.values && y.values ? x.shared === y.shared && x.values.every((v, i) => cmp(v.a, y.values[i].a) === 0 && cmp(v.b, y.values[i].b) === 0) : x.unknown === y.unknown;
  return pieces.reduce<AutoTablePiece[]>((out, p) => {
    const last = out.at(-1);
    if (last && same(last, p)) last.to = p.to; else out.push(p);
    return out;
  }, []);

  // The widths in the open interval around s, as affine functions of S.
  function distribute(s: Rational): Widths {
    const above = aboveAt(s), { a, b } = guesses(above), left = sub(one, a);
    // The widths where each column takes `width`, but those `growing`, which take start + share·(S·slope − from).
    const atMin = (i: number) => line(zero, min(i)), atTop = (i: number) => line(zero, top(i)), P = (i: number) => above.has(i) ? line(shares[i], zero) : atMin(i);
    const widths = (width: (i: number) => Affine, growing: number[], slope: Rational, from: Rational, share: (i: number) => Rational): Widths =>
      ({ values: idx.map(i => { const v = width(i); return growing.includes(i) ? line(add(v.a, mul(share(i), slope)), sub(v.b, mul(share(i), from))) : v; }) });
    const guess = (k: number) => add(mul(a, s), b[k]);
    if (cmp(s, g0) <= 0) return { values: idx.map(atMin) };
    // (A guess that is S at every width, percentages of 100% and nothing else, is reached: the later phases add 0 to it.)
    if (cmp(s, guess(0)) < 0) {
      // Percent columns grow from their minima toward P in proportion to (P − min): (S − g0)·(p·S − m) / (a·S − Σm).
      const growing = [...above], ratio = (i: number) => div(min(i), shares[i]);
      if (growing.some(i => cmp(ratio(i), ratio(growing[0])) !== 0))
        return { unknown: 'below the percentage guess, percent columns grow from unlike minima toward their shares in proportion to (share − minimum): the widths are not affine in the table width' };
      // Equal min / percent: each grows by p / a of S − g0.
      return widths(atMin, growing, one, g0, i => div(shares[i], a));
    }
    // Then the px columns, and then the auto ones, grow from min toward px (max) by their part of Σ(top − min).
    if (cmp(s, guess(1)) < 0) return widths(P, fixed, left, b[0], i => div(sub(top(i), min(i)), spread(fixed)));
    const pxAtTop = (i: number) => fixed.includes(i) ? atTop(i) : P(i);
    if (cmp(s, guess(2)) < 0) return { ...widths(pxAtTop, autos, left, b[1], i => div(sub(top(i), min(i)), spread(autos))), ...(autoSharesDiffer(columns) ? { shared: true } : {}) } as Widths;
    // Above g3 the auto columns, else the px, else the percent ones, share S − g3 by their max, px or percentage.
    const [growing, weight] = autos.length ? [autos, top] : fixed.length ? [fixed, top] : [pcts, (i: number) => shares[i]];
    const sum = total(growing.map(weight));
    return widths(i => pcts.includes(i) ? P(i) : atTop(i), growing, left, b[2], i => cmp(sum, zero) > 0 ? div(weight(i), sum) : div(one, q(growing.length)));
  }
}
