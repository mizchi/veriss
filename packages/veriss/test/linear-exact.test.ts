// linear.ts against integer arithmetic done here on a common denominator: the ends of ranges (open or closed) decide
// whether a width is reported, so every combination of a small grid is tried rather than samples.
import {expect, test} from 'vite-plus/test';
import {add, at, ceil, cells, cmp, constant, contains, decimal, div, exact, expression, floor, integerIn, intersect,
  midpoint, minus, mul, negativeRange, number, plus, q, scale, serializeRange, sub, greatest, least} from '../src/layout/linear.ts';

type Rational = {n: bigint; d: bigint};
type Range = {min: Rational; max: Rational; minInclusive: boolean; maxInclusive: boolean};

const flags = [true, false];
/** Every range between the quarter points 0..size/4, degenerate ones included. */
function ranges(size: number): {range: Range; has: (quarter: number) => boolean}[] {
  const out: {range: Range; has: (quarter: number) => boolean}[] = [];
  for (let lo = 0; lo <= size; lo++) for (let hi = lo; hi <= size; hi++) for (const minInclusive of flags) for (const maxInclusive of flags) {
    out.push({
      range: {min: q(lo / 4), max: q(hi / 4), minInclusive, maxInclusive},
      has: (x: number) => (x > lo || (x === lo && minInclusive)) && (x < hi || (x === hi && maxInclusive)),
    });
  }
  return out;
}

test('q reads decimal text exactly, keeps a rational as it is, and refuses anything past its digit bounds', () => {
  expect(q('-1.50')).toEqual({n: -3n, d: 2n});
  expect(q(12)).toEqual({n: 12n, d: 1n});
  expect(q('123456789012.12345678901234567890')).toEqual({n: 12345678901212345678901234567890n / 10n, d: 10n ** 19n});
  const third = div(q(1), q(3));
  expect(q(third)).toBe(third);
  expect(q('7.25')).toBe(q('7.25'));
  for (const bad of ['1234567890123', '1.123456789012345678901', '1e3', '.5', '1.', '', ' 1', '1 ', 'x1', '1x', '--1', '1.2.3', null, undefined]) {
    expect(() => q(bad), String(bad)).toThrow('Layout numbers require at most twelve integer and twenty decimal digits');
  }
});

test('arithmetic agrees with integers over a common denominator and stays in lowest terms', () => {
  const values: [number, number][] = [];
  for (let n = -6; n <= 6; n++) for (const d of [1, 2, 3, 4]) values.push([n, d]);
  const of = ([n, d]: [number, number]) => div(q(n), q(d));
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : Math.abs(a);
  const reduced = (n: number, d: number) => {
    const g = gcd(n, d) * Math.sign(d);
    return {n: BigInt(n / g), d: BigInt(d / g)};
  };
  for (const x of values) for (const y of values) {
    const [a, b] = x, [c, d] = y, label = `${a}/${b}, ${c}/${d}`;
    expect(add(of(x), of(y)), label).toEqual(reduced(a * d + c * b, b * d));
    expect(sub(of(x), of(y)), label).toEqual(reduced(a * d - c * b, b * d));
    expect(mul(of(x), of(y)), label).toEqual(reduced(a * c, b * d));
    if (c) expect(div(of(x), of(y)), label).toEqual(reduced(a * d, b * c));
    expect(cmp(of(x), of(y)), label).toBe(Math.sign(a * d - c * b) + 0);
  }
  expect(() => div(q(1), q(0))).toThrow('Zero rational denominator');
});

test('floor and ceil are exact on both sides of zero', () => {
  for (let n = -25; n <= 25; n++) for (const d of [1, 2, 3, 7]) {
    const x = div(q(n), q(d));
    expect(Number(floor(x)), `floor ${n}/${d}`).toBe(Math.floor(n / d));
    expect(Number(ceil(x)) + 0, `ceil ${n}/${d}`).toBe(Math.ceil(n / d) + 0);
  }
});

test('an intersection holds exactly the points both ranges hold, and is null when there are none', () => {
  const all = ranges(4);
  for (const a of all) for (const b of all) {
    const both = intersect(a.range, b.range), label = JSON.stringify([serializeRange(a.range), serializeRange(b.range)]);
    let some = false;
    // Eighths: between any two of the quarter points there is a point to tell an open range from an empty one.
    for (let eighth = -1; eighth <= 9; eighth++) {
      const inside = a.has(eighth / 2) && b.has(eighth / 2);
      some ||= inside;
      expect(Boolean(both && contains(both, div(q(eighth), q(8)))), `${label} at ${eighth}/8`).toBe(inside);
    }
    expect(both !== null, label).toBe(some);
  }
});

test('integerIn is the least integer of a range, never one an open end leaves out', () => {
  for (const {range, has} of ranges(12)) {
    const least = [0, 1, 2, 3].find(i => has(i * 4));
    expect(integerIn(range), JSON.stringify(serializeRange(range))).toEqual(least === undefined ? null : {n: BigInt(least), d: 1n});
  }
});

test('negativeRange is the whole range or nothing for a constant slack', () => {
  const range = {min: q(0), max: q(8), minInclusive: true, maxInclusive: false};
  expect(negativeRange({a: q(0), b: q(-1)}, range)).toBe(range);
  expect(negativeRange({a: q(0), b: q(0)}, range)).toBeNull();
  expect(negativeRange({a: q(0), b: q(1)}, range)).toBeNull();
});

test('cells cut a range at every boundary inside it, each point once and in order', () => {
  const domain = {min: q(0), max: q(4), minInclusive: true, maxInclusive: true};
  const show = (cs: Range[]) => cs.map(c => `${c.minInclusive ? '[' : '('}${exact(c.min)},${exact(c.max)}${c.maxInclusive ? ']' : ')'}`);
  expect(show(cells(domain, [q(3), q('1.5'), q(3), q(9), q(-1), q(4)]))).toEqual(
    ['[0,0]', '(0,3/2)', '[3/2,3/2]', '(3/2,3)', '[3,3]', '(3,4)', '[4,4]']);
  // An end the range leaves out is no cell of it.
  expect(show(cells({...domain, minInclusive: false}, [q(1)]))).toEqual(['[1,1]', '(1,4)', '[4,4]']);
});

test('affine expressions: sum, difference, scaling, value and text', () => {
  const x = {a: q(2), b: q('-0.5')}, y = {a: q('0.5'), b: q(3)};
  expect(expression(plus(x, y))).toEqual({coefficient: '5/2', constant: '5/2'});
  expect(expression(minus(x, y))).toEqual({coefficient: '3/2', constant: '-7/2'});
  expect(expression(scale(x, q(3)))).toEqual({coefficient: '6', constant: '-3/2'});
  expect(expression(constant(7))).toEqual({coefficient: '0', constant: '7'});
  expect(exact(at(x, q(10)))).toBe('39/2');
});

test('a range is serialized with its exact ends, and its midpoint is exact', () => {
  const range = {min: div(q(1), q(3)), max: q('2.5'), minInclusive: true, maxInclusive: false};
  expect(serializeRange(range)).toEqual({min: 1 / 3, max: 2.5, minInclusive: true, maxInclusive: false, minExact: '1/3', maxExact: '5/2'});
  expect(exact(midpoint(range))).toBe('17/12');
  expect(number(q('-0.25'))).toBe(-0.25);
});

test('decimal writes up to the twenty decimals and twelve integer digits q reads, and no more', () => {
  const twenty = '0.00000000000000000001';
  expect(decimal(q(twenty))).toBe(twenty);
  expect(decimal(div(q(twenty), q(10)))).toBeNull();
  expect(decimal(q('999999999999'))).toBe('999999999999');
  expect(decimal(add(q('999999999999'), q(1)))).toBeNull();
  expect(decimal(q('-0.05'))).toBe('-0.05');
});

test('least and greatest', () => {
  const half = div(q(1), q(2)), third = div(q(1), q(3));
  for (const [a, b] of [[half, third], [third, half]]) { expect(least(a, b)).toEqual(third); expect(greatest(a, b)).toEqual(half); }
  expect(least(half, half)).toEqual(half);
  expect(greatest(half, half)).toEqual(half);
});
