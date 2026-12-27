// The lengths a computed style may hold, as exact px. rem and env(safe-area-inset-*) resolve at layout time, against
// what the page being analysed says (the setters below, which the engine calls).
import { q, greatest, mul, exact, decimal } from './linear.ts';
import type { Rational } from './linear.ts';
import { scalar } from './region.ts';
import type { Expression } from './region.ts';

/** A computed style: property names (logical sizes, physical sides) to their text. */
export type Style = Readonly<Record<string, string>>;
export type SafeArea = Partial<Record<string, number | string>>;

const pointSize = /^(?:\d+(?:\.\d{1,20})?px|0)$/;
// rem resolves against the analysed html root's px font-size once the engine has seen it (setRootFontSize).
export let rootFontSize: Rational | null = null;
export function setRootFontSize(size: Rational | null): void { rootFontSize = size; }
// env(safe-area-inset-*) (optionally with a px fallback, or as max(px, env(…))) resolves at layout time against the
// declared safe area (setSafeArea; 0 without viewport-fit=cover, as browsers report).
const envPattern = /^env\(\s*safe-area-inset-(top|right|bottom|left)\s*(?:,\s*(\d+(?:\.\d{1,20})?px|0)\s*)?\)$/;
// (max(0, env(…)) is invalid: the 0 needs its unit.)
const maxEnv = /^max\(\s*(\d+(?:\.\d{1,20})?px)\s*,\s*(env\([^()]*\))\s*\)$/;
export let safeArea: SafeArea | 'unknown' | null = null;
export function setSafeArea(area: SafeArea | 'unknown' | null): void { safeArea = area; }

/** Parse-time check of a px or rem length: throws where px() could never read it. em (checklist D2) also resolves later,
 * against the element's font-size (computeStyle); else it is Unknown where used. */
export const pxSyntax = (text: string): void => { if (!/^\d+(?:\.\d{1,20})?r?em$/.test(text) && !envPattern.test(text) && !maxEnv.test(text)) px(text); };
// Spacing that varies with the viewport: a math function or a viewport unit, resolved per region of viewport sizes by the
// engine (spacingStates) into a px constant or a linear token. A percentage, var() or another env() than the safe area's
// inside is not.
const viewportSpacing = /^(?:(?:calc|min|max|clamp)\(|[+-]?(?:\d+(?:\.\d+)?|\.\d+)[sld]?v(?:w|h|min|max)$)/;
const insets = new RegExp(envPattern.source.slice(1, -1));
export const isViewportSpacing = (text: string): boolean => viewportSpacing.test(text) && !text.split(insets).some(rest => /%|\b(?:env|var)\(/.test(rest));
/** The env(safe-area-inset-*) that a text starts with, or undefined. */
export const leadingInset = (text: string): string | undefined => { const found = text.match(insets)?.[0]; return found !== undefined && text.startsWith(found) ? found : undefined; };
/** Parse-time check of a padding or a gap. (A bare negative length is invalid there: the browsers drop it.) */
export const spacingSyntax = (text: string): void => { if (!isViewportSpacing(text) || text.startsWith('-')) pxSyntax(text); };
// A resolved length x·W + y·H + b, above 0 over the region its style holds in. No px pattern matches it, so what reads
// spacing as a constant is Unknown on it (px() throws).
const linearToken = /^linear-length\((-?\d+\/\d+),(-?\d+\/\d+),(-?\d+\/\d+)\)$/;
export const linearLength = (e: Expression): string => `linear-length(${[e.x, e.y, e.b].map(v => `${v.n}/${v.d}`).join(',')})`;
const rational = (text: string): Rational => { const [n, d] = text.split('/'); return { n: BigInt(n), d: BigInt(d) }; };
/** A padding or a gap as a length of the viewport size. */
export function spacing(text: string): Expression {
  const m = linearToken.exec(text);
  return m ? { x: rational(m[1]), y: rational(m[2]), b: rational(m[3]) } : scalar(px(text));
}
/** The CSS a resolved length reads as (`5vw`, `calc(5vw + 4px)`), and any other value as it is. */
export function writtenLength(text: string): string {
  if (!linearToken.test(text)) return text;
  const { x, y, b } = spacing(text), terms = [[mul(x, q(100)), 'vw'], [mul(y, q(100)), 'vh'], [b, 'px']] as const;
  const written = terms.filter(([value]) => value.n !== 0n).map(([value, unit]) => { const d = decimal(value); return d === null ? `${exact(value)} * 1${unit}` : `${d}${unit}`; });
  return written.length === 1 && !written[0].includes('*') ? written[0] : `calc(${written.join(' + ')})`;
}
/** Whether spacing() reads it: not the UA's own padding ('ua'). */
export const isSpacing = (text: string): boolean => /^(?:0|\d+(?:\.\d+)?px)$/.test(text) || linearToken.test(text);
/** Whether a spacing is above 0. */
export const positiveSpacing = (text: string): boolean => linearToken.test(text) || px(text).n > 0n;
export function px(text: string): Rational {
  if (linearToken.test(text)) throw new Error('A padding or gap that varies with the viewport is not modeled here');
  const env = envPattern.exec(text), envMax = maxEnv.exec(text);
  if (envMax) return greatest(px(envMax[1]), px(envMax[2]));
  if (env) {
    if (safeArea === 'unknown') throw new Error(`${text}: viewport-fit=cover lets the page under the device's safe area; declare the safeArea option`);
    return q(String(safeArea?.[env[1]] ?? 0));
  }
  const rem = /^(\d+(?:\.\d{1,20})?)rem$/.exec(text);
  if (rem && rootFontSize) return mul(q(rem[1]), rootFontSize);
  if (!pointSize.test(text)) throw new Error(`Unsupported CSS pixel length: ${text}`);
  return q(text.replace('px', ''));
}
