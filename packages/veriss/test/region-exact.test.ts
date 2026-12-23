// region.mjs: the values it reports (spans, projections, serialized constraints) and what its filters may leave out.
// The expected values are worked out by hand on small polygons.
import {expect, test} from 'vite-plus/test';
import {div, exact, q} from '../src/layout/linear.mjs';
import {affine, clip, height, partition, projection, rectangle, scalar, serialize, span, spanIndex, spansApart, width} from '../src/layout/region.mjs';

const e = (x: number, y: number, b: number) => ({x: q(x), y: q(y), b: q(b)});
const box = (w: number, h: number) => rectangle({min: q(0), max: q(w)}, {min: q(0), max: q(h)});
/** The triangle (1,0) (10,0) (10,9): under the diagonal y = x - 1 of a 10 x 20 box. */
const triangle = () => clip(box(10, 20), e(1, -1, -1));

test('span: the least start and the greatest end over a region', () => {
  // start = x + 2y is 1 at (1,0) and 28 at (10,9); end = 3x - y is 3, 30 and 21 at the three vertices.
  expect(span(triangle(), e(1, 2, 0), e(3, -1, 0))).toEqual([1, 30]);
  expect(span(triangle(), e(1, 2, 0))).toEqual([1, 28]);
  expect(span(null, width)).toBeNull();
  expect(span({constraints: []}, width)).toBeNull();
  expect(span({vertices: [], constraints: []}, width)).toBeNull();
  // Past the doubles on one end only: no span, rather than a half-open one.
  const huge = {x: q(0), y: q(0), b: {n: 10n ** 400n, d: 1n}};
  expect(span(box(1, 1), scalar(0), huge)).toBeNull();
  expect(span(box(1, 1), {...huge, b: {n: -huge.b.n, d: 1n}}, scalar(0))).toBeNull();
});

test('spansApart: apart only past an allowance that grows with the magnitude, in either order', () => {
  const both = (s: number[] | null, t: number[] | null) => [spansApart(s, t), spansApart(t, s)];
  expect(both([0, 1], [2, 3])).toEqual([true, true]);
  expect(both([0, 1], [1, 3])).toEqual([false, false]);
  expect(both([0, 5], [2, 3])).toEqual([false, false]);
  // The allowance at 0 is 1e-6.
  expect(both([-1, 0], [0.9e-6, 1])).toEqual([false, false]);
  expect(both([-1, 0], [1e-6, 1])).toEqual([false, false]);
  expect(both([-1, 0], [1.1e-6, 1])).toEqual([true, true]);
  // At a million it is about 1, on both sides of zero.
  expect(both([0, 1e6], [1e6 + 0.9, 2e6])).toEqual([false, false]);
  expect(both([0, 1e6], [1e6 + 1.1, 2e6])).toEqual([true, true]);
  expect(both([-2e6, -1e6], [-1e6 + 0.9, 0])).toEqual([false, false]);
  expect(both([-2e6, -1e6], [-1e6 + 1.1, 0])).toEqual([true, true]);
  expect(both(null, [0, 1])).toEqual([false, false]);
  expect(both(null, null)).toEqual([false, false]);
});

// A page of rows 8 tall every 10, starting at `top`.
const rows = (top: number, n = 100) => Array.from({length: n}, (_, i) => [top + i * 10, top + i * 10 + 8]);

test('a span index leaves out nearly every row that is apart, wherever the page starts', () => {
  for (const top of [0, -500, 5000]) {
    const near = spanIndex(rows(top));
    for (const i of [0, 37, 99]) {
      const got = near([top + i * 10 + 2, top + i * 10 + 6]);
      expect(got).toContain(i);
      expect(got.every(Number.isInteger), String(got)).toBe(true);
      expect(got.length, `top ${top}, row ${i}: ${got}`).toBeLessThanOrEqual(3);
    }
  }
});

test('a span index tests a wide span against each query, with the allowance at both of its ends', () => {
  const near = spanIndex([...rows(0), [300, 600]]), wide = 100;
  for (const [query, meets] of [[[100, 105], false], [[700, 705], false], [[400, 405], true], [[290, 300], true], [[600, 610], true],
    // Within spansApart's allowance (0.0003 and 0.0006 there) of either end; well past it.
    [[290, 300 - 1e-4], true], [[600 + 1e-4, 610], true], [[290, 299], false], [[601, 610], false]] as [number[], boolean][]) {
    expect(near(query).includes(wide), JSON.stringify(query)).toBe(meets);
  }
});

test('a span index never leaves out an item within the allowance of either end of the query', () => {
  // Three buckets of 1 over [0, 3]: the third item starts at a bucket edge the query ends just short of.
  const near = spanIndex([[0, 0.5], [1, 1.8], [2, 3]]);
  expect(spansApart([1.5, 2 - 1e-7], [2, 3])).toBe(false);
  expect(near([1.5, 2 - 1e-7])).toContain(2);
  // The allowance is the one of the query's far end (about 1 at a million), not of its near end at 0.
  const far = spanIndex([...rows(0), [1e6 + 0.9, 2e6]]);
  expect(spansApart([0, 1e6], [1e6 + 0.9, 2e6])).toBe(false);
  expect(far([0, 1e6])).toContain(100);
});

test('a span index gives an item without a finite span to every query, and every item to a query without one', () => {
  const near = spanIndex([...rows(0), [NaN, 5], [5, Infinity], null]);
  const got = near([502, 506]);
  expect(got.slice(-3)).toEqual([100, 101, 102]);
  expect(got).toContain(50);
  expect(got.length).toBeLessThanOrEqual(6);
  for (const query of [null, [NaN, 5], [5, Infinity]]) expect(near(query)).toHaveLength(103);
  expect(spanIndex([])([0, 1])).toEqual([]);
});

test('projection: the exact range of each axis, open where the region leaves its end out, and kept per region', () => {
  // y < x - 1 in the box: the vertex (1,0) is left out, so x > 1, and y stays below 9.
  const open = clip(box(10, 20), e(1, -1, -1), true);
  expect(projection(open, 'x')).toEqual({min: 1, max: 10, minInclusive: false, maxInclusive: true, minExact: '1', maxExact: '10'});
  expect(projection(open, 'y')).toEqual({min: 0, max: 9, minInclusive: true, maxInclusive: false, minExact: '0', maxExact: '9'});
  expect(projection(open, 'x')).toBe(projection(open, 'x'));
  expect(Object.isFrozen(projection(open, 'y'))).toBe(true);
  const third = clip(box(10, 20), e(3, 0, -1));
  expect(projection(third, 'x')).toMatchObject({min: 1 / 3, minExact: '1/3', minInclusive: true});
});

test('clip keeps only the constraints that still cut the region, and is null for an empty one', () => {
  expect(clip(box(10, 10), e(1, 0, 5))!.constraints).toEqual([]);
  const once = clip(box(10, 10), e(1, 0, -2)), twice = clip(once, e(1, 0, -4));
  expect(serialize(twice).constraints).toEqual([{coefficient: '1', constant: '-4', strict: false}]);
  expect(clip(box(10, 10), e(1, 0, -11))).toBeNull();
  // Touching at an edge: a segment when closed, nothing when open.
  expect(clip(box(10, 10), e(1, 0, -10))!.vertices).toHaveLength(2);
  expect(clip(box(10, 10), e(1, 0, -10), true)).toBeNull();
  expect(partition(box(10, 10), e(1, 0, -11), '=')).toMatchObject({yes: []});
});

test('serialize: exact vertices, and each constraint scaled by the magnitude of its first variable', () => {
  const text = (region: unknown) => serialize(region);
  expect(text(triangle())).toEqual({
    vertices: [{width: '1', height: '0'}, {width: '10', height: '0'}, {width: '10', height: '9'}],
    constraints: [{coefficient: '1', constant: '-1', strict: false, heightCoefficient: '-1'}],
  });
  // -2x + 12 >= 0 keeps its direction; a height-only constraint is scaled by the height.
  expect(text(clip(box(10, 10), e(-2, 0, 12))).constraints).toEqual([{coefficient: '-1', constant: '6', strict: false}]);
  expect(text(clip(box(10, 10), e(0, 4, -12), true)).constraints).toEqual([{coefficient: '0', constant: '-3', strict: true, heightCoefficient: '1'}]);
  // A constraint without a variable says nothing about the region.
  expect(text({...box(1, 1), constraints: [{slack: e(0, 0, 1), strict: false}]}).constraints).toEqual([]);
  // The same line twice, closed and open: open, in either order.
  const line = {slack: e(1, 0, 0), strict: false}, strict = {slack: e(2, 0, 0), strict: true};
  for (const constraints of [[line, strict], [strict, line]]) {
    expect(text({...box(1, 1), constraints}).constraints).toEqual([{coefficient: '1', constant: '0', strict: true}]);
  }
});

test('affine: the height coefficient appears only where there is one', () => {
  expect(affine({x: div(q(1), q(3)), y: q(0), b: q(-2)})).toEqual({coefficient: '1/3', constant: '-2'});
  expect(affine(height)).toEqual({coefficient: '0', constant: '0', heightCoefficient: '1'});
  expect(exact(width.x)).toBe('1');
});
