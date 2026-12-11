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
import { q, add, sub, mul, div, cmp } from './linear.mjs';

const zero = q(0), one = q(1), hundred = q(100);
const total = list => list.reduce(add, zero);
const line = (a, b) => ({ a, b });
// Chromium keeps these estimates in LayoutUnit (1/64 px), truncating.
const floor64 = x => { const n = x.n * 64n, f = n / x.d - (n % x.d !== 0n && n < 0n ? 1n : 0n); return div(q(String(f)), q(64)); };

/** Percentages clamped in column order so the sum stays at most 100% (Chromium: max(0, 100% − earlier columns)); 0% is none. */
export function clampPercents(percents) {
  let used = zero;
  return percents.map(p => {
    if (p === null || p === undefined) return null;
    const room = sub(hundred, used), kept = cmp(p, room) > 0 ? (cmp(room, zero) > 0 ? room : zero) : p;
    used = add(used, kept);
    return cmp(kept, zero) > 0 ? kept : null;
  });
}

/** The max-content width of the column grid for a shrink-to-fit table, or null when the percentages leave it unbounded. */
export function autoTableMaxContent(columns) {
  const mins = total(columns.map(c => c.min));
  let max = total(columns.map(c => c.fixed ?? c.max)), estimate = zero, others = zero, percents = zero;
  for (const c of columns) {
    const top = c.fixed ?? c.max;
    if (c.percent) { percents = add(percents, c.percent); if (cmp(top, zero) > 0) { const e = floor64(div(mul(hundred, top), c.percent)); if (cmp(e, estimate) > 0) estimate = e; } }
    else others = add(others, top);
  }
  if (cmp(percents, hundred) > 0) percents = hundred;
  if (cmp(percents, zero) > 0) {
    if (cmp(others, zero) > 0) {
      if (cmp(percents, hundred) === 0) return null;
      const f = floor64(div(mul(hundred, others), sub(hundred, percents)));
      if (cmp(f, max) > 0) max = f;
    }
    if (cmp(estimate, max) > 0) max = estimate;
  }
  return cmp(max, mins) < 0 ? mins : max;
}

export function autoTableColumns(columns) {
  const n = columns.length, idx = [...Array(n).keys()];
  const shares = columns.map(c => c.percent ? div(c.percent, hundred) : null);
  const isPct = i => shares[i] !== null, isFixed = i => !isPct(i) && Boolean(columns[i].fixed), isAuto = i => !isPct(i) && !isFixed(i);
  const min = i => columns[i].min, top = i => isFixed(i) ? columns[i].fixed : columns[i].max;
  const g0 = total(idx.map(min));
  // Where a percent column's share reaches its minimum: below it holds the minimum (P = min), above it is percent·S.
  const thresholds = idx.filter(isPct).map(i => div(min(i), shares[i]));
  // In an interval where the set of percent columns above their minimum is fixed, each guess is a·S + b.
  const guesses = above => {
    const a = total(idx.filter(i => isPct(i) && above.has(i)).map(i => shares[i]));
    const b1 = total(idx.filter(i => !(isPct(i) && above.has(i))).map(min));
    const b2 = add(b1, total(idx.filter(isFixed).map(i => sub(top(i), min(i)))));
    const b3 = add(b2, total(idx.filter(isAuto).map(i => sub(top(i), min(i)))));
    return { a, b: [b1, b2, b3] };
  };
  const aboveAt = s => new Set(idx.filter(i => isPct(i) && cmp(mul(shares[i], s), min(i)) > 0));
  // Breakpoints: the thresholds, g0, and where S meets each guess inside each interval of the thresholds.
  const sorted = list => [...new Map(list.map(x => [`${x.n}/${x.d}`, x])).values()].sort(cmp);
  const sampleIn = (lo, hi) => lo === null ? sub(hi, one) : hi === null ? add(lo, one) : div(add(lo, hi), q(2));
  const base = sorted([...thresholds, g0]);
  const points = [...base];
  for (let k = 0; k <= base.length; k++) {
    const lo = k ? base[k - 1] : null, hi = k < base.length ? base[k] : null;
    const { a, b } = guesses(aboveAt(sampleIn(lo, hi)));
    if (cmp(a, one) >= 0) continue; // S ≤ a·S + b everywhere: one phase.
    for (const bk of b) { const t = div(bk, sub(one, a)); if ((lo === null || cmp(t, lo) > 0) && (hi === null || cmp(t, hi) < 0)) points.push(t); }
  }
  const cuts = sorted(points);
  const pieces = [];
  for (let k = 0; k <= cuts.length; k++) {
    const from = k ? cuts[k - 1] : null, to = k < cuts.length ? cuts[k] : null;
    pieces.push({ from, to, ...distribute(sampleIn(from, to)) });
  }
  // Merge neighbours with the same result (fewer regions for the engine).
  return pieces.reduce((out, p) => {
    const last = out.at(-1);
    const same = last && (last.unknown && p.unknown ? last.unknown === p.unknown : !last.unknown && !p.unknown && last.values.every((v, i) => cmp(v.a, p.values[i].a) === 0 && cmp(v.b, p.values[i].b) === 0));
    if (same) last.to = p.to; else out.push(p);
    return out;
  }, []);

  // The widths in the open interval around s, as affine functions of S.
  function distribute(s) {
    const above = aboveAt(s), { a, b } = guesses(above);
    const P = i => above.has(i) ? line(shares[i], zero) : line(zero, min(i));
    const atMin = i => line(zero, min(i));
    const guessAt = k => add(mul(a, s), b[k]);
    const phase = cmp(g0, s) >= 0 ? 0 : [0, 1, 2].findIndex(k => cmp(guessAt(k), s) >= 0) + 1 || 4;
    if (phase === 0) return { values: idx.map(atMin) };
    if (phase === 1) {
      // Percent columns grow from their minima toward P in proportion to (P − min): (S − g0)·(p·S − m) / (a·S − Σm).
      const growing = idx.filter(i => isPct(i) && above.has(i));
      // g1 ≡ S (a = 1, nothing else): every column is at P exactly.
      if (cmp(a, one) === 0 && cmp(b[0], zero) === 0) return { values: idx.map(P) };
      const ratio = growing.length ? div(min(growing[0]), shares[growing[0]]) : zero;
      if (growing.some(i => cmp(div(min(i), shares[i]), ratio) !== 0))
        return { unknown: 'below the percentage guess, percent columns grow from unlike minima toward their shares in proportion to (share − minimum): the widths are not affine in the table width' };
      // Equal min / percent: each grows by p / a of S − g0.
      return { values: idx.map(i => growing.includes(i) ? line(div(shares[i], a), sub(min(i), mul(g0, div(shares[i], a)))) : atMin(i)) };
    }
    if (phase === 2) {
      // px columns grow from min toward px by (px − min) / Σ(px − min) of S − g1 (equally when that is 0).
      const fixed = idx.filter(isFixed), spread = total(fixed.map(i => sub(top(i), min(i))));
      const share = i => cmp(spread, zero) > 0 ? div(sub(top(i), min(i)), spread) : div(one, q(fixed.length));
      // min + share·(S − g1), g1 = a·S + b1.
      return { values: idx.map(i => isPct(i) ? P(i) : isFixed(i) ? line(mul(share(i), sub(one, a)), sub(min(i), mul(share(i), b[0]))) : atMin(i)) };
    }
    if (phase === 3) {
      const autos = idx.filter(isAuto), spread = total(autos.map(i => sub(top(i), min(i))));
      const share = i => cmp(spread, zero) > 0 ? div(sub(top(i), min(i)), spread) : div(one, q(autos.length));
      // auto: min + share·(S − g2), g2 = a·S + b2.
      return { values: idx.map(i => isPct(i) ? P(i) : isFixed(i) ? line(zero, top(i)) : line(mul(share(i), sub(one, a)), sub(min(i), mul(share(i), b[1])))) };
    }
    // Above g3: the rest S − g3 = (1 − a)·S − b3.
    const rest = line(sub(one, a), sub(zero, b[2]));
    const grow = (v, k) => line(add(v.a, mul(rest.a, k)), add(v.b, mul(rest.b, k)));
    const autos = idx.filter(isAuto), fixed = idx.filter(isFixed), pcts = idx.filter(isPct);
    if (autos.length) {
      const sumMax = total(autos.map(top));
      return { values: idx.map(i => isPct(i) ? P(i) : isFixed(i) ? line(zero, top(i)) : grow(line(zero, top(i)), cmp(sumMax, zero) > 0 ? div(top(i), sumMax) : div(one, q(autos.length)))) };
    }
    if (fixed.length) {
      const sumMax = total(fixed.map(top));
      return { values: idx.map(i => isPct(i) ? P(i) : grow(line(zero, top(i)), cmp(sumMax, zero) > 0 ? div(top(i), sumMax) : div(one, q(fixed.length)))) };
    }
    const sumPct = total(pcts.map(i => shares[i]));
    return { values: idx.map(i => grow(P(i), div(shares[i], sumPct))) };
  }
}
