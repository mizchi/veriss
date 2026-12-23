import { q, add, sub, mul, div, cmp, exact, number } from './linear.ts';
import type { Numeric, Rational, SerializedRange } from './linear.ts';

/** x·width + y·height + b. */
export interface Expression { readonly x: Rational; readonly y: Rational; readonly b: Rational }
export interface Point { readonly x: Rational; readonly y: Rational }
/** slack >= 0, or > 0 when strict. */
export interface Constraint { slack: Expression; strict: boolean }
/** A bounded convex region of viewport sizes: its vertices in order, and the constraints that cut its edges. */
export interface Region { vertices: Point[]; constraints: Constraint[] }
/** The ends of an interval in doubles. */
export type Span = readonly number[];
export interface SerializedExpression { coefficient: string; constant: string; heightCoefficient?: string }
export type Relation = '<' | '<=' | '>' | '>=' | '=';
type Ends = { min: Rational; max: Rational };

const z = q(0);
export const scalar = (value: Numeric): Expression => ({ x: z, y: z, b: q(value) });
export const width: Expression = { x: q(1), y: z, b: z };
export const height: Expression = { x: z, y: q(1), b: z };
export const sum = (a: Expression, b: Expression): Expression => ({ x: add(a.x, b.x), y: add(a.y, b.y), b: add(a.b, b.b) });
export const times = (a: Expression, k: Rational): Expression => ({ x: mul(a.x, k), y: mul(a.y, k), b: mul(a.b, k) });
export const diff = (a: Expression, b: Expression): Expression => sum(a, times(b, q(-1)));
export const evaluate = (a: Expression, p: Point): Rational => add(add(mul(a.x, p.x), mul(a.y, p.y)), a.b);
export const affine = (a: Expression): SerializedExpression => ({ coefficient: exact(a.x), constant: exact(a.b), ...(cmp(a.y, z) ? { heightCoefficient: exact(a.y) } : {}) });
const key = (p: Point) => `${exact(p.x)},${exact(p.y)}`;
const unique = (points: Point[]) => [...new Map(points.map(p => [key(p), p] as const)).values()];
export const sample = (region: Region): Point => {
  const n = q(region.vertices.length);
  return { x: div(region.vertices.map(p => p.x).reduce(add, z), n), y: div(region.vertices.map(p => p.y).reduce(add, z), n) };
};
/**
 * Where an interval [start, end] of linear expressions can lie over a region, in doubles: [the least start, the
 * greatest end] (a linear expression on a convex polygon is extreme at a vertex). Each value is exact before it becomes a
 * double, so it is off by one rounding at most (within spansApart's margin). null without vertices or a finite value.
 */
export function span(region: Partial<Region> | null | undefined, start: Expression, end: Expression = start): [number, number] | null {
  const vertices = region?.vertices;
  if (!vertices?.length) return null;
  const at = (e: Expression, v: Point) => number(evaluate(e, v));
  let lo = Infinity, hi = -Infinity;
  for (const v of vertices) { lo = Math.min(lo, at(start, v)); hi = Math.max(hi, at(end, v)); }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
}
/** Two spans leave a gap wider than the doubles' rounding: no point of one is in the other. A missing span is not apart. */
export const spansApart = (s: Span | null | undefined, t: Span | null | undefined): boolean => !!s && !!t && (s[1] + 1e-6 * (1 + Math.abs(s[1])) < t[0] || t[1] + 1e-6 * (1 + Math.abs(t[1])) < s[0]);
/**
 * An index over spans (one per item, null for an item that has none): `near(span)` gives, in ascending order, the
 * indexes of every item whose span is not apart from `span` (spansApart), possibly with a few that are, and every item
 * without a span. A null span gives every index. What lets a judge visit only the boxes that may meet a target instead
 * of every box (#12): on a long page nearly every pair is apart.
 * (Buckets, not a sorted sweep: an ancestor spans the whole page, and a sweep from it visits every row again. A span
 * over more than a few buckets is kept in a list tested against each query instead: stored in every bucket it covers,
 * n coincident wide spans, texts on one line, would cost n² per query.)
 */
export function spanIndex(spans: (Span | null | undefined)[]): (span: Span | null | undefined) => number[] {
  const always: number[] = [], kept: [number, number, number][] = [];
  let lo = Infinity, hi = -Infinity;
  spans.forEach((s, i) => {
    if (!s || !Number.isFinite(s[0]) || !Number.isFinite(s[1])) { always.push(i); return; }
    const a = Math.min(s[0], s[1]), b = Math.max(s[0], s[1]);
    kept.push([i, a, b]); lo = Math.min(lo, a); hi = Math.max(hi, b);
  });
  const all = spans.map((_, i) => i);
  if (!kept.length) return () => all;
  // (A bucket is at least as tall as the median span, so only spans far longer than most, ancestors, are wide.)
  const median = kept.map(([, a, b]) => b - a).sort((x, y) => x - y)[kept.length >> 1];
  const size = Math.max((hi - lo) / kept.length, median, 1e-9), count = Math.min(kept.length, Math.floor((hi - lo) / size) + 1);
  const bucket = (v: number) => Math.min(count - 1, Math.max(0, Math.floor((v - lo) / size)));
  const buckets = Array.from({ length: count }, (): number[] => []), wide: [number, number, number][] = [];
  for (const [i, a, b] of kept) if (bucket(b) - bucket(a) >= 4) wide.push([i, a, b]); else for (let k = bucket(a); k <= bucket(b); k++) buckets[k].push(i);
  const scale = Math.max(Math.abs(lo), Math.abs(hi));
  return s => {
    if (!s || !Number.isFinite(s[0]) || !Number.isFinite(s[1])) return all;
    const a = Math.min(s[0], s[1]), b = Math.max(s[0], s[1]);
    // (Twice spansApart's tolerance at the largest magnitude involved, so no pair it keeps is left out.)
    const tol = 2e-6 * (1 + Math.max(scale, Math.abs(a), Math.abs(b)));
    const picked = new Set(always);
    for (let k = bucket(a - tol); k <= bucket(b + tol); k++) for (const i of buckets[k]) picked.add(i);
    for (const [i, from, to] of wide) if (from <= b + tol && to >= a - tol) picked.add(i);
    return [...picked].sort((x, y) => x - y);
  };
}
export function rectangle(inline: Ends, block: Ends): Region {
  return { vertices: unique([{ x: inline.min, y: block.min }, { x: inline.max, y: block.min }, { x: inline.max, y: block.max }, { x: inline.min, y: block.max }]), constraints: [] };
}
/** Exact clipping of a bounded convex region by slack >= 0 (or > 0). */
export function clip(region: Region, slack: Expression, strict: boolean = false): Region | null {
  const vertices: Point[] = [], points = region.vertices;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const av = evaluate(slack, a), bv = evaluate(slack, b);
    const ai = cmp(av, z) >= 0, bi = cmp(bv, z) >= 0;
    if (ai) vertices.push(a);
    if (ai !== bi) {
      const t = div(av, sub(av, bv));
      vertices.push({ x: add(a.x, mul(t, sub(b.x, a.x))), y: add(a.y, mul(t, sub(b.y, a.y))) });
    }
  }
  // A constraint that every vertex satisfies strictly is implied by the (convex) polygon: it is dropped, so the list
  // stays near the polygon's edge count however many splits led here (each clip re-checks the list).
  const kept = unique(vertices);
  if (!kept.length) return null;
  const binding = (c: Constraint) => kept.some(v => cmp(evaluate(c.slack, v), z) <= 0);
  // A constraint the list already holds (the same slack and strictness: a region clipped again by an edge it was cut
  // with, as when it is intersected with a piece of itself) is not added again. It changes nothing in the region, but
  // every later clip re-checks each copy at every vertex: pairwise intersections piled up hundreds of copies of a few
  // edges (the occlusion judges on a frame) and made each clip cost that much more.
  const same = (c: Constraint) => c.strict === strict && !cmp(c.slack.x, slack.x) && !cmp(c.slack.y, slack.y) && !cmp(c.slack.b, slack.b);
  const result = { vertices: kept, constraints: (region.constraints.some(same) ? region.constraints : [...region.constraints, { slack, strict }]).filter(binding) };
  // The centroid lies in the relative interior, including degenerate lines/points.
  const point = sample(result);
  if (result.constraints.some(c => cmp(evaluate(c.slack, point), z) < (c.strict ? 1 : 0))) return null;
  return result;
}
const present = (region: Region | null): region is Region => Boolean(region);
export function partition(region: Region, slack: Expression, relation: Relation): { yes: Region[]; no: Region[] } {
  const negative = times(slack, q(-1));
  if (relation === '>=' || relation === '>') return { yes: [clip(region, slack, relation === '>')].filter(present), no: [clip(region, negative, relation === '>=')].filter(present) };
  if (relation === '<=' || relation === '<') return partition(region, negative, relation === '<' ? '>' : '>=');
  const equal = clip(region, slack);
  return { yes: [equal && clip(equal, negative)].filter(present), no: [clip(region, slack, true), clip(region, negative, true)].filter(present) };
}
// A region is not changed once made (clip and partition make new ones), so its projections are kept.
const projections = { x: new WeakMap<Region, Readonly<SerializedRange>>(), y: new WeakMap<Region, Readonly<SerializedRange>>() };
export function projection(region: Region, axis: 'x' | 'y'): Readonly<SerializedRange> {
  const kept = projections[axis].get(region);
  if (kept) return kept;
  const result = Object.freeze(project(region, axis));
  projections[axis].set(region, result);
  return result;
}
function project(region: Region, axis: 'x' | 'y'): SerializedRange {
  const values = region.vertices.map(p => p[axis]).sort(cmp), min = values[0], max = values.at(-1)!;
  const variable = axis === 'x' ? width : height;
  const includes = (value: Rational) => { const one = clip(region, diff(variable, scalar(value))); return Boolean(one && clip(one, diff(scalar(value), variable))); };
  return { min: number(min), max: number(max), minInclusive: includes(min), maxInclusive: includes(max), minExact: exact(min), maxExact: exact(max) };
}
export function serialize(region: Region): { vertices: { width: string; height: string }[]; constraints: (SerializedExpression & { strict: boolean })[] } {
  const constraints=new Map<string,SerializedExpression & {strict:boolean}>();
  for(const c of region.constraints) {
    const variable=[c.slack.x,c.slack.y].find(value=>cmp(value,z)!==0);
    if(!variable) continue; // A feasible region's constant constraints are tautologies.
    const magnitude=cmp(variable,z)<0 ? mul(variable,q(-1)) : variable;
    const normalized=affine(times(c.slack,div(q(1),magnitude))),key=JSON.stringify(normalized);
    constraints.set(key,{...normalized,strict:c.strict || (constraints.get(key)?.strict ?? false)});
  }
  return {vertices:region.vertices.map(p=>({width:exact(p.x),height:exact(p.y)})),constraints:[...constraints.values()]};
}
