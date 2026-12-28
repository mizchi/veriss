// auto-table.ts on its own: percentages, the shrink-to-fit width, and the pieces of the distribution, compared at many
// widths with the rule itself evaluated at that width (the guesses of the module's header, in exact rationals).
import {expect, test} from 'vite-plus/test';
import {add, at, cmp, div, mul, q, sub} from '../src/layout/linear.ts';
import type {Rational} from '../src/layout/linear.ts';
import {autoSharesDiffer, autoTableColumns, autoTableMaxContent, clampPercents} from '../src/layout/auto-table.ts';
import type {AutoColumn} from '../src/layout/auto-table.ts';

const auto = (min: number, max = min): AutoColumn => ({min: q(min), max: q(max)});
const fixed = (min: number, px: number, max = min): AutoColumn => ({...auto(min, max), fixed: q(px)});
const percent = (min: number, p: number | string, max = min): AutoColumn => ({...auto(min, max), percent: q(p)});
const total = (list: Rational[]) => list.reduce(add, q(0));

test('percentages are capped at 100% in all, in column order', () => {
  expect(clampPercents([q(60), null, q(60), q(10), undefined])).toEqual([q(60), null, q(40), null, null]);
  expect(clampPercents([q(0), q(100), q('0.5')])).toEqual([null, q(100), null]);
  expect(clampPercents([q('99.5'), q('0.5')])).toEqual([q('99.5'), q('0.5')]);
});

test('the shrink-to-fit width', () => {
  const width = (...columns: AutoColumn[]) => autoTableMaxContent(columns);
  expect(width(auto(10, 30), fixed(5, 20, 90))).toEqual(q(50));
  expect(width({min: q(50), max: q(20)})).toEqual(q(50)); // (never under the minima)
  // A percent column's maximum as its share: 30 / 20% = 150. In 1/64px, truncated: 10 / 30% = 33.328125.
  expect(width(percent(10, 20, 30))).toEqual(q(150));
  expect(width(percent(10, 30), percent(5, 70))).toEqual(q('33.328125'));
  expect(width({...percent(10, 50, 30), fixed: q(40)})).toEqual(q(80));
  // The others as the rest: 60 / (100% − 40%) = 100, 10 / 70% = 14.28125 (under the sum of the maxima, 20).
  expect(width(percent(10, 40), auto(10, 60))).toEqual(q(100));
  expect(width(percent(10, 30), auto(10, 10))).toEqual(q('33.328125'));
  expect(width(percent(1, 70), auto(10, 20), fixed(5, 5))).toEqual(q('83.328125'));
  // No room for the others: unbounded, unless they take none.
  expect(width(percent(10, 100), auto(1))).toBe(null);
  expect(width(percent(10, 60), percent(10, 50), auto(1))).toBe(null);
  expect(width(percent(10, 100), auto(0))).toEqual(q(10));
  expect(width(percent(0, 50), auto(0))).toEqual(q(0));
});

/** The widths at S by the rule, or null where the percent columns grow from unlike minima. */
function rule(columns: AutoColumn[], S: Rational): Rational[] | null {
  const kind = columns.map(c => c.percent ? 0 : c.fixed ? 1 : 2), tops = columns.map(c => c.fixed ?? c.max);
  const share = columns.map(c => c.percent ? div(mul(c.percent, S), q(100)) : q(0));
  const guesses = [columns.map(c => c.min)];
  for (const k of [0, 1, 2]) guesses.push(guesses[k].map((v, i) => kind[i] !== k ? v : k ? tops[i] : cmp(share[i], v) > 0 ? share[i] : v));
  const sums = guesses.map(total), k = sums.findIndex(g => cmp(S, g) <= 0);
  if (k === 0) return guesses[0];
  if (k > 0) {
    if (cmp(S, sums[k]) === 0) return guesses[k];
    const part = div(sub(S, sums[k - 1]), sub(sums[k], sums[k - 1]));
    if (k === 1) {
      const growing = columns.filter((c, i) => c.percent && cmp(share[i], c.min) > 0), ratio = (c: AutoColumn) => div(c.min, c.percent!);
      if (growing.some(c => cmp(ratio(c), ratio(growing[0])) !== 0)) return null;
    }
    return guesses[k].map((v, i) => add(guesses[k - 1][i], mul(part, sub(v, guesses[k - 1][i]))));
  }
  const last = kind.includes(2) ? 2 : kind.includes(1) ? 1 : 0, weights = columns.map((c, i) => kind[i] !== last ? q(0) : last ? tops[i] : c.percent!);
  const equal = cmp(total(weights), q(0)) === 0, weight = equal ? kind.map(k => q(k === last ? 1 : 0)) : weights;
  return guesses[3].map((v, i) => add(v, mul(sub(S, sums[3]), div(weight[i], total(weight)))));
}

test('the pieces give the widths of the rule at every width, joined where the result is the same', () => {
  const sets: AutoColumn[][] = [
    [auto(10)], [auto(10, 40)], [auto(10, 40), auto(20, 25)], [auto(0), auto(0)], [auto(10), auto(0)], [fixed(10, 50)], [fixed(10, 50), fixed(20, 20)], [fixed(0, 0), fixed(0, 0)], [fixed(10, 50, 90), auto(20, 100)], [fixed(10, 50), auto(20)],
    [percent(10, 50)], [percent(10, 100)], [percent(5, 100), fixed(0, 0)], [percent(5, 100), auto(0)], [percent(30, 50), percent(1, 50), fixed(0, 0), auto(0)], [percent(5, 100), fixed(0, 9), auto(0, 4)], [percent(0, 100)], [percent(10, 20), percent(10, 20)], [percent(10, 10), percent(30, 30)], [percent(10, 10), percent(30, 30), auto(5, 10)], [percent(10, 25), percent(30, 75)], [percent(30, 10), percent(10, 60)], [percent(30, 50), percent(1, 50)], [percent(5, 100), auto(20, 60)],
    [percent(10, 20), auto(20, 100)], [percent(60, 20), auto(20, 100), auto(5, 5)], [percent(10, 20), fixed(20, 50)], [percent(10, 20), fixed(20, 50, 99), auto(5, 80)], [percent(20, 40), percent(10, 20), fixed(20, 50), auto(5, 80)], [percent(80, 40), percent(1, 20), fixed(20, 50), fixed(3, 9), auto(5, 80), auto(0, 7)],
    [percent(0, 30), percent(0, 30), auto(5, 6)], [{...percent(10, 20), fixed: q(90)}, auto(10, 20)], [percent(40, 60), percent(20, 30), percent(30, 10)], [percent(70, '12.5'), auto(3, 9), fixed(1, 2)],
    [percent(300, 40), percent(100, 30), percent(10, 30)], [percent(90, 50), percent(10, 40), auto(30, 60)],
  ];
  let unknown = 0;
  for (const columns of sets) {
    const pieces = autoTableColumns(columns), name = JSON.stringify(columns, (_, v) => typeof v === 'bigint' ? String(v) : v);
    expect(pieces[0].from, name).toBe(null);
    expect(pieces.at(-1)!.to, name).toBe(null);
    pieces.forEach((piece, i) => {
      const next = pieces[i + 1];
      if (next) {
        expect(next.from, name).toEqual(piece.to);
        expect([next.values, next.unknown, Boolean(next.shared)], name).not.toEqual([piece.values, piece.unknown, Boolean(piece.shared)]);
      }
      const from = piece.from ?? sub(piece.to!, q(50)), to = piece.to ?? add(from, q(500));
      for (const part of ['0', '0.125', '0.5', '0.875']) {
        const S = add(from, mul(sub(to, from), q(part)));
        if (part === '0' && piece.unknown) continue; // (at its start one column only begins to grow)
        const widths = rule(columns, S);
        expect(piece.values?.map(v => at(v, S)) ?? null, `${name} at ${S.n}/${S.d}`).toEqual(widths);
        if (!widths) { unknown++; expect(piece.unknown).toMatch(/^below the percentage guess, percent columns grow from unlike minima .* not affine in the table width$/); }
      }
    });
  }
  expect(unknown).toBeGreaterThan(3);
});

test('browsers share the room between min and max differently unless one column grows or all in one proportion', () => {
  expect(autoSharesDiffer([auto(10, 40), auto(20, 25)])).toBe(true);
  expect(autoSharesDiffer([auto(10, 40), auto(20, 80), auto(5, 20)])).toBe(false);
  expect(autoSharesDiffer([auto(10, 40), auto(20, 80), auto(5, 21)])).toBe(true);
  // One column that grows: beside one that cannot, a px one and a percent one.
  expect(autoSharesDiffer([auto(10, 40), auto(25)])).toBe(false);
  expect(autoSharesDiffer([auto(10, 40), fixed(20, 50, 90), percent(5, 20, 70)])).toBe(false);
  expect(autoSharesDiffer([auto(10), auto(20)])).toBe(false);
  expect(autoSharesDiffer([])).toBe(false);
});

test('only the piece where the auto columns grow toward their max is marked as shared', () => {
  // Assignable width 100 and up: percent (20%), then auto 10 to 40 and 20 to 25, then above their maxima.
  const pieces = autoTableColumns([percent(5, 20), auto(10, 40), auto(20, 25)]);
  expect(pieces.filter(p => p.shared).map(p => [p.from, p.to])).toEqual([[q('37.5'), q('81.25')]]);
  expect(autoTableColumns([percent(5, 20), auto(10, 40), auto(20, 80)]).some(p => p.shared)).toBe(false);
});
