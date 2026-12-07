// Prototype: a bounded convex polytope in (x, y, t) in exact rationals, clipped by half-spaces a·p + b >= 0.
// Vertices carry the set of constraints tight at them; the new vertices of a clip are where the plane cuts an edge
// (two vertices that share at least two tight constraints: in 3D an edge lies on two faces).
import {q, add, sub, mul, div, cmp} from '../../packages/veriss/src/layout/linear.mjs';
import {clip as clip2, rectangle} from '../../packages/veriss/src/layout/region.mjs';
const z = q(0);
const ev = (c, p) => add(add(add(mul(c.x, p.x), mul(c.y, p.y)), mul(c.t, p.t)), c.b);
function box3(x0, x1, y0, y1, t0, t1) {
  const cs = [{x: q(1), y: z, t: z, b: q(-x0)}, {x: q(-1), y: z, t: z, b: q(x1)}, {x: z, y: q(1), t: z, b: q(-y0)}, {x: z, y: q(-1), t: z, b: q(y1)}, {x: z, y: z, t: q(1), b: q(-t0)}, {x: z, y: z, t: q(-1), b: q(t1)}];
  const vs = [];
  for (const [xi, xv] of [[0, x0], [1, x1]]) for (const [yi, yv] of [[2, y0], [3, y1]]) for (const [ti, tv] of [[4, t0], [5, t1]]) vs.push({p: {x: q(xv), y: q(yv), t: q(tv)}, tight: new Set([xi, yi, ti])});
  return {cs, vs};
}
function clip3(poly, c) {
  const k = poly.cs.length, vals = poly.vs.map(v => ev(c, v.p)), keep = [];
  poly.vs.forEach((v, i) => { if (cmp(vals[i], z) >= 0) keep.push({p: v.p, tight: cmp(vals[i], z) === 0 ? new Set([...v.tight, k]) : v.tight}); });
  if (!keep.length) return null;
  if (keep.length === poly.vs.length) return poly; // (the constraint is implied)
  const added = [];
  for (let i = 0; i < poly.vs.length; i++) for (let j = i + 1; j < poly.vs.length; j++) {
    const a = vals[i], b = vals[j];
    if (!((cmp(a, z) > 0 && cmp(b, z) < 0) || (cmp(a, z) < 0 && cmp(b, z) > 0))) continue;
    let shared = 0; for (const s of poly.vs[i].tight) if (poly.vs[j].tight.has(s)) shared++;
    if (shared < 2) continue;
    const u = div(a, sub(a, b)), P = poly.vs[i].p, Q = poly.vs[j].p;
    const tight = new Set([...poly.vs[i].tight].filter(s => poly.vs[j].tight.has(s))); tight.add(k);
    added.push({p: {x: add(P.x, mul(u, sub(Q.x, P.x))), y: add(P.y, mul(u, sub(Q.y, P.y))), t: add(P.t, mul(u, sub(Q.t, P.t)))}, tight});
  }
  return {cs: [...poly.cs, c], vs: [...keep, ...added]};
}
// The workload: random constraints of the engine's kind (widths compared with px values: mostly x and t, some y).
const rnd = (s => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; })(7);
const pick = () => { const kx = [0, 1, -1, 0.5, -0.5][Math.floor(rnd() * 5)], kt = [0, 1, -1, 2, -2][Math.floor(rnd() * 5)], ky = rnd() < 0.2 ? [1, -1][Math.floor(rnd() * 2)] : 0;
  return {kx, ky, kt, b: Math.round((-(kx * (320 + rnd() * 960)) - ky * (600 + rnd() * 300) - kt * (40 + rnd() * 4)) * 64) / 64}; };
const N = 20000, constraints = Array.from({length: N}, pick);
// Each region in the engine is clipped a few times along one path: sequences of up to 6 clips from a fresh region.
let t3 = performance.now(), calls3 = 0, maxV = 0, sumV = 0;
for (let i = 0; i < N; i += 6) { let p = box3(320, 1280, 600, 900, 40, 44); for (let j = i; j < Math.min(N, i + 6) && p; j++) { const c = constraints[j]; p = clip3(p, {x: q(c.kx), y: q(c.ky), t: q(c.kt), b: q(c.b)}); calls3++; if (p) { maxV = Math.max(maxV, p.vs.length); sumV += p.vs.length; } } }
t3 = performance.now() - t3;
let t2 = performance.now(), calls2 = 0;
for (let i = 0; i < N; i += 6) { let r = rectangle({min: q(320), max: q(1280)}, {min: q(600), max: q(900)}); for (let j = i; j < Math.min(N, i + 6) && r; j++) { const c = constraints[j]; r = clip2(r, {x: q(c.kx), y: q(c.ky), b: q(c.b + c.kt * 42)}); calls2++; } }
t2 = performance.now() - t2;
console.log(`2D: ${calls2} clips ${t2.toFixed(0)}ms (${(t2 / calls2 * 1000).toFixed(1)}µs each)`);
console.log(`3D: ${calls3} clips ${t3.toFixed(0)}ms (${(t3 / calls3 * 1000).toFixed(1)}µs each), vertices avg ${(sumV / calls3).toFixed(1)} max ${maxV}`);
