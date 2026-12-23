// The lengths a computed style may hold, as exact px. rem and env(safe-area-inset-*) resolve at layout time, against
// what the page being analysed says (the setters below, which the engine calls).
import { q, greatest, mul } from './linear.ts';
import type { Rational } from './linear.ts';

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
export function px(text: string): Rational {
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
