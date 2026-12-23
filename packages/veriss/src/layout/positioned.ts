import { q, div } from './linear.ts';
import { scalar, sum, diff, times } from './region.ts';
import type { Expression } from './region.ts';
import { px } from './lengths.ts';
import type { Style } from './lengths.ts';

/** A point or a size, one expression for each axis. */
export interface Axes { inline: Expression; block: Expression }

/** One px length or percentage of the basis. */
function atom(value: string, basis: Expression): Expression {
  // env(safe-area-inset-*): the device's inset (the safeArea option; 0 without viewport-fit=cover, as browsers report).
  if (/^env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)$/.test(value)) return scalar(px(value));
  const match = /^(?:\+(?=\d))?(-?\d+(?:\.\d{1,20})?)(px|%)$/.exec(value);
  if (!match) throw new Error(`Unsupported positioned length: ${value}`);
  const [, number, unit] = match;
  return unit === '%' ? times(basis, div(q(number), q(100))) : scalar(q(number));
}
/** An inset: a px length, a percentage of the basis, or a calc() that adds and subtracts them (at most 16 terms). */
export function insetLength(text: string, basis: Expression): Expression {
  // (Only outside calc() is a zero without a unit a length.)
  if (text === '0') return scalar(q(0));
  if (!text.startsWith('calc(')) return atom(text, basis);
  const terms = /^calc\(((?:[^()]|\([^()]*\))+)\)$/.exec(text)?.[1].trim().split(/\s+([+-])\s+/);
  if (!terms || terms.length > 31) throw new Error(`Unsupported positioned calc: ${text}`);
  let result = atom(terms[0], basis);
  for (let i = 1; i < terms.length; i += 2) result = (terms[i] === '+' ? sum : diff)(result, atom(terms[i + 1], basis));
  return result;
}

/** A px margin (negative too) of an absolutely positioned box; auto and % margins are not modeled. */
export const absoluteMarginText = (value: string | undefined): boolean => value === undefined || /^(?:0|-?\d+(?:\.\d{1,20})?px)$/.test(value);
function marginLength(style: Style, key: string): Expression {
  const value: string | undefined = style[key];
  if (!absoluteMarginText(value)) throw new Error(`Unsupported margin on an absolutely positioned box: ${key}: ${value}`);
  return scalar(q((value ?? '0').replace('px', '')));
}

/**
 * Where an absolutely positioned box of a size sits in its containing block.
 * A px margin moves the margin box off the inset (CSS 2 §10.3.7, §10.6.4): the border box starts at the start inset plus
 * the start margin, or ends at the end inset less the end margin.
 * @param staticPosition where the box sits on an axis whose insets are both auto (relative to the containing block), when
 * known. (On such an axis margins are Unknown upstream.)
 */
export function absoluteOrigin(style: Style, containing: Axes, size: Axes, staticPosition?: Partial<Axes>): Axes {
  const coordinate = (start: string, end: string, axis: 'inline' | 'block'): Expression => {
    const basis = containing[axis];
    if (style[start] === 'auto' && style[end] === 'auto') {
      const known = staticPosition?.[axis];
      if (!known) throw new Error(`Absolute positioning with no inset on the ${axis} axis needs its static position, which is not known here`);
      return known;
    }
    if (style[start] !== 'auto' && style[end] !== 'auto') throw new Error(`Absolute positioning with both insets on the ${axis} axis (${start} and ${end}) is not modeled`);
    if (style[start] !== 'auto') return sum(insetLength(style[start], basis), marginLength(style, `margin-${start}`));
    return diff(diff(diff(basis, insetLength(style[end], basis)), marginLength(style, `margin-${end}`)), size[axis]);
  };
  return { inline: coordinate('left', 'right', 'inline'), block: coordinate('top', 'bottom', 'block') };
}
