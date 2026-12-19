// The integer viewport widths worth testing in a browser around each violated interval of a report: the integers on
// both sides of each end, with the diagnostics that needed them. Everything is exact (rationals); a browser lays out at
// integer widths, so an interval that holds no integer keeps its exact counterexample instead of a rounded width.
import {rational} from './layout/smt.mjs';
import {add, ceil, cmp, contains, div, exact, floor, integerIn, midpoint, mul, q, serializeRange, sub} from './layout/linear.mjs';

const rangeOf = range => ({min: rational(range.minExact), max: rational(range.maxExact), minInclusive: range.minInclusive, maxInclusive: range.maxInclusive});
const integer = n => ({n, d: 1n});

// The widths of a convex region (the serialized LayoutRegion) at height h: the closed polygon cut by the line, its ends
// open where a strict constraint is zero there. null when the line misses it.
function slice(region, h) {
  const points = region.vertices.map(v => ({x: rational(v.width), y: rational(v.height)})), xs = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], da = cmp(a.y, h), db = cmp(b.y, h);
    if (da === 0) xs.push(a.x);
    if (da * db < 0) xs.push(add(a.x, mul(div(sub(h, a.y), sub(b.y, a.y)), sub(b.x, a.x))));
  }
  if (!xs.length) return null;
  xs.sort(cmp);
  const holds = x => region.constraints.every(c => {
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
function widthsAt(d, h) {
  if (!d.range) return 'all';
  if (!d.region && !d.heightRange) return rangeOf(d.range);
  if (h === undefined) return undefined;
  if (d.region) return slice(d.region, h);
  return contains(rangeOf(d.heightRange), h) ? rangeOf(d.range) : null;
}
const covers = (where, w) => where === 'all' || where === undefined || (where !== null && contains(where, w));

/** See widths.d.mts. */
export function witnessWidths(report, {select = () => true, height} = {}) {
  const scope = report?.scope?.viewport;
  if (!scope || !Array.isArray(report.diagnostics)) throw new TypeError('witnessWidths takes a LayoutSummary');
  const domain = rangeOf(scope), heights = scope.height ? rangeOf(scope.height) : null;
  if (height !== undefined && (!Number.isSafeInteger(height) || height <= 0 || (heights && !contains(heights, integer(BigInt(height))))))
    throw new RangeError(`The height ${height} is not an integer in the analysed height range`);
  // A browser needs an integer height inside the analysed range: by default its least one.
  const least = heights && integerIn(heights);
  if (heights && height === undefined && !least) throw new RangeError('The analysed height range holds no integer height: pass one');
  const h = height !== undefined ? integer(BigInt(height)) : least ?? undefined;

  const selected = report.diagnostics.map((d, index) => ({d, index, where: widthsAt(d, h)}))
    .filter(({d}) => d.severity === 'error' && d.range && select(d));
  const unknowns = report.diagnostics.filter(d => d.severity === 'unknown').map(d => widthsAt(d, h));
  const rows = new Map(), exactRows = [];
  const identity = (d, index) => ({diagnostic: index, code: d.code, ...(d.box !== undefined ? {box: d.box} : {}), ...(d.path !== undefined ? {path: d.path} : {})});
  for (const {d, index, where} of selected) {
    if (!where) {
      exactRows.push({...identity(d, index), reason: where === null ? 'other-height' : 'no-height', interval: d.range,
        ...(d.witness ? {viewportExact: d.witness.viewportExact, ...(d.witness.viewportHeightExact ? {viewportHeightExact: d.witness.viewportHeightExact} : {})} : {})});
      continue;
    }
    const interval = serializeRange(where);
    if (!integerIn(where)) {
      // The report's witness when it lies in the interval (at this height), else the interval's midpoint.
      const witness = d.witness && contains(where, rational(d.witness.viewportExact)) ? d.witness.viewportExact : exact(midpoint(where));
      exactRows.push({...identity(d, index), reason: 'no-integer-width', interval, viewportExact: witness, ...(h ? {viewportHeightExact: exact(h)} : {})});
    }
    for (const end of ['min', 'max']) {
      const at = where[end], below = floor(at), above = ceil(at);
      for (const n of new Set([below - 1n, below, above, above + 1n])) {
        const w = integer(n);
        if (n <= 0n || !contains(domain, w)) continue;
        const width = Number(n), reasons = rows.get(width) ?? new Map();
        rows.set(width, reasons);
        const reason = reasons.get(index) ?? {...identity(d, index), interval, inside: contains(where, w), bounds: []};
        reasons.set(index, reason);
        reason.bounds.push({end, at: exact(at), inclusive: where[`${end}Inclusive`], edge: cmp(at, domain[end]) === 0});
      }
    }
  }
  // The prediction over the selected diagnostics: violated where one holds; unknown where one may hold (it depends on
  // a height not given) or an Unknown covers the width; clear only otherwise.
  const predict = w => {
    if (selected.some(({where}) => where && where !== 'all' && contains(where, w))) return 'violated';
    if (selected.some(({where}) => where === undefined) || unknowns.some(where => covers(where, w))) return 'unknown';
    return 'clear';
  };
  const widths = [...rows].sort(([a], [b]) => a - b).map(([width, reasons]) => ({width, predicted: predict(integer(BigInt(width))),
    reasons: [...reasons.values()].sort((a, b) => a.diagnostic - b.diagnostic)}));
  return {viewport: scope, ...(h !== undefined ? {height: Number(h.n)} : {}), widths, exact: exactRows};
}
