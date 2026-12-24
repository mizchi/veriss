// The integer viewport widths worth testing in a browser around each violated interval of a report: the integers on
// both sides of each end, with the diagnostics that needed them. Everything is exact (rationals); a browser lays out at
// integer widths, so an interval that holds no integer keeps its exact counterexample instead of a rounded width.
import {rational} from './layout/smt.ts';
import {add, ceil, cmp, contains, div, exact, floor, integerIn, midpoint, mul, q, serializeRange, sub} from './layout/linear.ts';
import type {LayoutDiagnostic, LayoutRange, LayoutSummary} from './layout-contracts.ts';
import type {Rational} from './layout/linear.ts';
import type { SerializedRange } from './layout/linear.ts';

export interface WitnessWidthsOptions {
  /** Which error diagnostics with a range to sample (default: all of them). The prediction is over these only. */
  select?: (diagnostic: LayoutDiagnostic) => boolean;
  /** The browser's viewport height: an integer in the analysed height range (default: its least integer). A diagnostic
   * that depends on the height is cut at this height. Without a height range in the report, it is only carried along. */
  height?: number;
}
export interface DiagnosticRef {
  /** Index in report.diagnostics. */
  diagnostic: number;
  code: string; box?: string; path?: string;
}
export interface WidthReason extends DiagnosticRef {
  /** Where the diagnostic holds at the plan's height (exact ends in minExact/maxExact). */
  interval: LayoutRange;
  /** Whether this width is in the interval: inside, the browser should show the violation. Outside, this diagnostic
   * says nothing about the width (see WidthCase.predicted). */
  inside: boolean;
  /** The interval's ends this width is next to (both for a single-width interval). edge: the end is the analysed
   * range's own, so the violation may go on past it. */
  bounds: {end: 'min' | 'max'; at: string; inclusive: boolean; edge: boolean}[];
}
export interface WidthCase {
  width: number;
  /** Over the selected diagnostics: violated where one holds; unknown where an Unknown covers the width or a selected
   * diagnostic depends on a height not given; clear otherwise (no selected diagnostic holds and nothing is Unknown). */
  predicted: 'violated' | 'clear' | 'unknown';
  reasons: WidthReason[];
}
export interface ExactCounterexample extends DiagnosticRef {
  /** no-integer-width: the interval holds no integer width, so no browser width reproduces it; other-height: it holds
   * at other heights than the plan's only; no-height: it depends on the height and the plan has none. */
  reason: 'no-integer-width' | 'other-height' | 'no-height';
  interval: LayoutRange;
  /** The exact counterexample (the report's witness, or the interval's midpoint). */
  viewportExact?: string;
  viewportHeightExact?: string;
}
export interface WidthPlan {
  /** The analysed width range: no width outside it is sampled. */
  viewport: LayoutSummary['scope']['viewport'];
  height?: number;
  /** Unique integer widths, ascending, each with every diagnostic that needed it. */
  widths: WidthCase[];
  exact: ExactCounterexample[];
}


const rangeOf = (range: SerializedRange) => ({min: rational(range.minExact), max: rational(range.maxExact), minInclusive: range.minInclusive, maxInclusive: range.maxInclusive});
const integer = (n: bigint) => ({n, d: 1n});

// The widths of a convex region (the serialized LayoutRegion) at height h: the closed polygon cut by the line, its ends
// open where a strict constraint is zero there. null when the line misses it.
function slice(region: any, h: Rational) {
  const points = region.vertices.map((v: any) => ({x: rational(v.width), y: rational(v.height)})), xs = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], da = cmp(a.y, h), db = cmp(b.y, h);
    if (da === 0) xs.push(a.x);
    if (da * db < 0) xs.push(add(a.x, mul(div(sub(h, a.y), sub(b.y, a.y)), sub(b.x, a.x))));
  }
  if (!xs.length) return null;
  xs.sort(cmp);
  const holds = (x: Rational) => region.constraints.every((c: any) => {
    const sign = cmp(add(add(mul(rational(c.coefficient), x), mul(rational(c.heightCoefficient ?? '0'), h)), rational(c.constant)), q(0));
    return c.strict ? sign > 0 : sign >= 0;
  });
  const range = {min: xs[0], max: xs.at(-1), minInclusive: holds(xs[0]), maxInclusive: holds(xs.at(-1))};
  // A strict edge along the line itself leaves nothing of it.
  const empty = cmp(range.min, range.max) === 0 ? !range.minInclusive : !holds(midpoint(range));
  return empty ? null : range;
}

// Where a diagnostic holds at height h: 'all' (no range: every width), a range, null (nowhere at h), or undefined (it
// depends on the height and h is not given).
function widthsAt(d: LayoutDiagnostic, h: Rational | undefined) {
  if (!d.range) return 'all';
  if (!d.region && !d.heightRange) return rangeOf(d.range);
  if (h === undefined) return undefined;
  if (d.region) return slice(d.region, h);
  return contains(rangeOf(d.heightRange!), h) ? rangeOf(d.range) : null;
}
const covers = (where: any, w: { n: bigint; d: bigint; }) => where === 'all' || where === undefined || (where !== null && contains(where, w));

/** The integer widths on both sides of each end of each violated interval, inside the analysed range. No browser. */
export function witnessWidths(report: LayoutSummary, {select = () => true, height}: WitnessWidthsOptions = {}): WidthPlan {
  const scope = report?.scope?.viewport;
  if (!scope || !Array.isArray(report.diagnostics)) throw new TypeError('witnessWidths takes a LayoutSummary');
  const domain: any = rangeOf(scope), heights = scope.height ? rangeOf(scope.height) : null;
  if (height !== undefined && (!Number.isSafeInteger(height) || height <= 0 || (heights && !contains(heights, integer(BigInt(height))))))
    throw new RangeError(`The height ${height} is not an integer in the analysed height range`);
  // A browser needs an integer height inside the analysed range: by default its least one.
  const least = heights && integerIn(heights);
  if (heights && height === undefined && !least) throw new RangeError('The analysed height range holds no integer height: pass one');
  const h = height !== undefined ? integer(BigInt(height)) : least ?? undefined;

  const selected = report.diagnostics.map((d, index) => ({d, index, where: widthsAt(d, h)}))
    .filter(({d}) => d.severity === 'error' && d.range && select(d));
  const unknowns = report.diagnostics.filter(d => d.severity === 'unknown').map(d => widthsAt(d, h));
  const rows = new Map<number, any>(), exactRows = [];
  const identity = (d: LayoutDiagnostic, index: number) => ({diagnostic: index, code: d.code, ...(d.box !== undefined ? {box: d.box} : {}), ...(d.path !== undefined ? {path: d.path} : {})});
  for (const {d, index, where} of selected) {
    if (!where) {
      exactRows.push({...identity(d, index), reason: where === null ? 'other-height' : 'no-height', interval: d.range,
        ...(d.witness ? {viewportExact: d.witness.viewportExact, ...(d.witness.viewportHeightExact ? {viewportHeightExact: d.witness.viewportHeightExact} : {})} : {})});
      continue;
    }
    const interval = serializeRange(where as any);
    if (!integerIn(where as any)) {
      // The report's witness when it lies in the interval (at this height), else the interval's midpoint.
      const witness = d.witness && contains(where as any, rational(d.witness.viewportExact)) ? d.witness.viewportExact : exact(midpoint(where as any));
      exactRows.push({...identity(d, index), reason: 'no-integer-width', interval, viewportExact: witness, ...(h ? {viewportHeightExact: exact(h)} : {})});
    }
    for (const end of ['min', 'max']) {
      const at = (where as any)[end], below = floor(at), above = ceil(at);
      for (const n of new Set([below - 1n, below, above, above + 1n])) {
        const w = integer(n);
        if (n <= 0n || !contains(domain, w)) continue;
        const width = Number(n), reasons = rows.get(width) ?? new Map();
        rows.set(width, reasons);
        const reason = reasons.get(index) ?? {...identity(d, index), interval, inside: contains(where as any, w), bounds: []};
        reasons.set(index, reason);
        reason.bounds.push({end, at: exact(at), inclusive: (where as any)[`${end}Inclusive`], edge: cmp(at, domain[end]) === 0});
      }
    }
  }
  // The prediction over the selected diagnostics: violated where one holds; unknown where one may hold (it depends on
  // a height not given) or an Unknown covers the width; clear only otherwise.
  const predict = (w: { n: bigint; d: bigint; }) => {
    if (selected.some(({where}) => where && where !== 'all' && contains(where as any, w))) return 'violated';
    if (selected.some(({where}) => where === undefined) || unknowns.some(where => covers(where, w))) return 'unknown';
    return 'clear';
  };
  const widths = [...rows].sort(([a], [b]) => a - b).map(([width, reasons]) => ({width, predicted: predict(integer(BigInt(width))),
    reasons: [...reasons.values()].sort((a, b) => a.diagnostic - b.diagnostic)}));
  return {viewport: scope, ...(h !== undefined ? {height: Number(h.n)} : {}), widths, exact: exactRows as any} as any;
}
