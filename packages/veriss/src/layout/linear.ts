// Exact rational affine arithmetic. Browser rounding is outside this model.

/** A rational in lowest terms: `d` is positive. */
export interface Rational { readonly n: bigint; readonly d: bigint }
/** What q() reads: a rational, or a number or decimal text. */
export type Numeric = Rational | number | string;
/** a·width + b. */
export interface Affine { readonly a: Rational; readonly b: Rational }
export interface Range { min: Rational; max: Rational; minInclusive: boolean; maxInclusive: boolean }
export interface SerializedRange { min: number; max: number; minInclusive: boolean; maxInclusive: boolean; minExact: string; maxExact: string }

const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a < 0n ? -a : a; };
const make = (n: bigint, d = 1n): Rational => {
  if (!d) throw new Error('Zero rational denominator');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d); return { n: n / g, d: d / g };
};
// q() of the same number or text recurs throughout a layout: its rational is kept (a frozen value; none is mutated).
const parsed = new Map<string, Rational>();
export function q(value: Numeric): Rational {
  if ((value as Rational | undefined)?.n !== undefined) return value as Rational;
  const text = String(value);
  const kept = parsed.get(text);
  if (kept) return kept;
  if (parsed.size > 100_000) parsed.clear();
  const result = Object.freeze(parseRational(text));
  parsed.set(text, result);
  return result;
}
function parseRational(text: string): Rational {
  // A decimal is an exact rational at any precision (a script writes 80 / 3 + 'px' as 26.666666666666668px); the
  // bound only keeps the numbers finite text.
  if (!/^-?\d{1,12}(?:\.\d{1,20})?$/.test(text)) throw new Error('Layout numbers require at most twelve integer and twenty decimal digits');
  const digits = text.split('.')[1]?.length ?? 0;
  return make(BigInt(text.replace('.', '')), 10n ** BigInt(digits));
}
// Integers and zero, the common operands, need no gcd: the result is already in lowest terms (every operand is: q()
// and smt.mjs's rational() give them so).
export const add = (x: Rational, y: Rational): Rational => x.d === 1n && y.d === 1n ? { n: x.n + y.n, d: 1n } : x.n === 0n ? y : y.n === 0n ? x : make(x.n * y.d + y.n * x.d, x.d * y.d);
export const sub = (x: Rational, y: Rational): Rational => x.d === 1n && y.d === 1n ? { n: x.n - y.n, d: 1n } : y.n === 0n ? x : make(x.n * y.d - y.n * x.d, x.d * y.d);
/** The lesser and the greater of two (equal ones are the same rational). */
export const least = (a: Rational, b: Rational): Rational => cmp(a, b) < 0 ? a : b;
export const greatest = (a: Rational, b: Rational): Rational => cmp(a, b) < 0 ? b : a;
export const mul = (x: Rational, y: Rational): Rational => x.n === 0n ? x : y.n === 0n ? y : x.d === 1n && y.d === 1n ? { n: x.n * y.n, d: 1n } : make(x.n * y.n, x.d * y.d);
export const div = (x: Rational, y: Rational): Rational => make(x.n * y.d, x.d * y.n);
export const cmp = (x: Rational, y: Rational): -1 | 0 | 1 => { const delta = x.n * y.d - y.n * x.d; return delta < 0n ? -1 : delta > 0n ? 1 : 0; };
export const number = (x: Rational): number => Number(x.n) / Number(x.d);
export const exact = (x: Rational): string => x.d === 1n ? String(x.n) : `${x.n}/${x.d}`;
// The exact decimal text of a rational that q() reads back as the same value (a finite decimal within its digit
// bounds), or null. Unlike String(number(x)), never the nearest double of a value it is not.
export function decimal(x: Rational): string | null {
  let digits = 0;
  while ((10n ** BigInt(digits)) % x.d !== 0n) if (++digits > 20) return null;
  const unit = 10n ** BigInt(digits), abs = (x.n < 0n ? -x.n : x.n) * unit / x.d;
  const text = `${x.n < 0n ? '-' : ''}${abs / unit}${digits ? `.${String(abs % unit).padStart(digits, '0')}` : ''}`;
  return /^-?\d{1,12}(?:\.\d{1,20})?$/.test(text) ? text : null;
}
export const constant = (value: Numeric): Affine => ({ a: q(0), b: q(value) });
export const plus = (x: Affine, y: Affine): Affine => ({ a: add(x.a, y.a), b: add(x.b, y.b) });
export const minus = (x: Affine, y: Affine): Affine => ({ a: sub(x.a, y.a), b: sub(x.b, y.b) });
export const scale = (x: Affine, factor: Rational): Affine => ({ a: mul(x.a, factor), b: mul(x.b, factor) });
export const at = (x: Affine, width: Rational): Rational => add(mul(x.a, width), x.b);
export const expression = (x: Affine): { coefficient: string; constant: string } => ({ coefficient: exact(x.a), constant: exact(x.b) });
export function intersect(x: Range, y: Range): Range | null {
  const lo = cmp(x.min, y.min), hi = cmp(x.max, y.max);
  const result = {
    min: lo >= 0 ? x.min : y.min, max: hi <= 0 ? x.max : y.max,
    minInclusive: lo === 0 ? x.minInclusive && y.minInclusive : lo > 0 ? x.minInclusive : y.minInclusive,
    maxInclusive: hi === 0 ? x.maxInclusive && y.maxInclusive : hi < 0 ? x.maxInclusive : y.maxInclusive,
  };
  const order = cmp(result.min, result.max);
  return order < 0 || (order === 0 && result.minInclusive && result.maxInclusive) ? result : null;
}
export function contains(range: Range, point: Rational): boolean {
  const lo = cmp(point, range.min), hi = cmp(point, range.max);
  return (lo > 0 || (lo === 0 && range.minInclusive)) && (hi < 0 || (hi === 0 && range.maxInclusive));
}
export const floor = (x: Rational): bigint => { const f = x.n / x.d; return f * x.d > x.n ? f - 1n : f; };
export const ceil = (x: Rational): bigint => -floor({ n: -x.n, d: x.d });
/** The least integer in a range, or null when it holds none (between two integers, or a fractional point). */
export function integerIn(range: Range): Rational | null {
  const least = ceil(range.min), open = !range.minInclusive && least * range.min.d === range.min.n;
  const point = { n: open ? least + 1n : least, d: 1n };
  return contains(range, point) ? point : null;
}
export const midpoint = (range: Range): Rational => div(add(range.min, range.max), q(2));
export const serializeRange = (range: Range): SerializedRange => ({ min: number(range.min), max: number(range.max), minInclusive: range.minInclusive, maxInclusive: range.maxInclusive, minExact: exact(range.min), maxExact: exact(range.max) });
/** The complete subset of a finite interval where affine slack is strictly negative. */
export function negativeRange(slack: Affine, range: Range): Range | null {
  const slope = cmp(slack.a, q(0));
  if (!slope) return cmp(slack.b, q(0)) < 0 ? range : null;
  const root = div(sub(q(0), slack.b), slack.a);
  if (slope > 0) return intersect(range, { ...range, max: root, maxInclusive: false });
  return intersect(range, { ...range, min: root, minInclusive: false });
}
export function cells(domain: Range, boundaries: Rational[]): Range[] {
  const points = [...new Map([domain.min, domain.max, ...boundaries].filter(p => contains(domain, p)).map(p => [exact(p), p] as const)).values()].sort(cmp);
  const result: Range[] = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    result.push({ min: point, max: point, minInclusive: true, maxInclusive: true });
    if (i + 1 < points.length) result.push({ min: point, max: points[i + 1], minInclusive: false, maxInclusive: false });
  }
  return result;
}
