// Exact rationals ("n/d" strings) for the region vertices and affine coefficients.
const frac = (s: any) => { const [n, d = '1'] = String(s).split('/'); return [BigInt(n), BigInt(d)]; };
const add = ([a, b]: any, [c, d]: any) => [a * d + c * b, b * d];
const mul = ([a, b]: any, [c, d]: any) => [a * c, b * d];
const sign = ([n, d]: any) => (n === 0n ? 0 : (n < 0n) === (d < 0n) ? 1 : -1);
const at = (affine: any, w: any, h: any) => add(add(mul(frac(affine.coefficient), w), mul(frac(affine.heightCoefficient ?? '0'), h)), frac(affine.constant));
const verticesOf = (row: any) => row.region?.vertices?.length ? row.region.vertices.map((v: any) => [frac(v.width), frac(v.height)])
  : [[row.range.minExact, row.heightRange?.minExact], [row.range.maxExact, row.heightRange?.minExact], [row.range.maxExact, row.heightRange?.maxExact], [row.range.minExact, row.heightRange?.maxExact]].map(([w, h]) => [frac(w), frac(h)]);
// blockStart - height is affine, so its minimum over the (convex) region is at a vertex: <= 0 there means the box may
// start in the first view (the boundary counts as in it: kept rather than dropped).
export const mayStartAboveFold = (row: any): any => !row.rect || verticesOf(row).some(([w, h]: any) => sign(add(at(row.rect.blockStart, w, h), mul([-1n, 1n], h))) <= 0);
