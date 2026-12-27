// A form field's default width, measured in a browser (contract.control): the border box, with the computed style it was
// measured under. The width follows the font, the padding and border, the native look (WebKit drops it for an author
// background) and more, so every value of the style must be the same, except those that do not decide it.
import type {Styles} from './types.ts';

/** The fields whose width a browser takes from size, cols or the control itself. */
export const isSizedField = (box: {tag: string; pseudo?: unknown; inputType?: string}): boolean => !box.pseudo && (box.tag === 'textarea'
  || (box.tag === 'input' && ['text', 'email', 'search', 'password', 'tel', 'url', 'number', 'date', 'time', 'datetime-local', 'month', 'week', 'range', undefined].includes(box.inputType)));

// Measured in Chromium, Firefox and WebKit: none of these changes the default width. (The width's own properties are
// applied by the layout to the measured width.)
const irrelevant = /^(?:margin-|flex-|grid-|align-|justify-|order$|(?:row|column)-gap$|(?:min-|max-)?(?:inline|block)-size$|left$|right$|top$|bottom$|position$|float$|display$|z-index$|color$|caret-color$|cursor$|opacity$|visibility$|pointer-events$|outline-|line-height$|text-align$|scroll-|transition-)/;
const sizes = /^(?:font-|padding-|border-(?:left|right|top|bottom)$|letter-spacing$|word-spacing$)/;
const relative = /\d(?:em|rem|ex|rex|ch|rch|ic|ric|cap|rcap|r?lh|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))\b|%|\(|^(?:larger|smaller|bolder|lighter)$/i;

/** The author declarations that drop WebKit's native look, whatever their value (their $sources keys; measured in WebKit). */
export const nativeLookKeys: string[] = ['background-color', 'background-image', ...['top', 'right', 'bottom', 'left'].flatMap(side => [`border-${side}`, `border-${side}-color`])];

/** The values that may decide the field's width. (author-look: the declarations above that
 * the CSS makes, and those the cascade does not hold.) */
export function controlStyle(style: Styles): Record<string, string> {
  return {...Object.fromEntries(Object.entries(style).filter(([key, value]) => !key.startsWith('$') && !irrelevant.test(key) && value !== undefined).map(([key, value]) => [key, String(value)])),
    'author-look': [...nativeLookKeys.filter(key => style.$sources?.[key]), ...(style.$fieldLook ?? []), ...(style.$fontLook ?? [])].join(' ')};
}

/** Whether a width measured under `measured` is the field's under `style`. A relative value is not known to be the same. */
export function controlHolds(style: Styles, measured: Record<string, string>): boolean {
  const now = controlStyle(style), keys = Object.keys(now);
  return keys.length === Object.keys(measured).length && !/var\(/i.test(now['author-look']) && keys.every(key => now[key] === measured[key] && !(sizes.test(key) && key !== 'font-family' && relative.test(now[key])));
}

const lengths = (style: Styles, keys: string[]) => keys.map(key => /^\d+(?:\.\d+)?px$/.test(String(style[key])) ? Number(String(style[key]).slice(0, -2)) : style[key] === '0' ? 0 : NaN);

/**
 * The style with the measured width written as its px width, or the style unchanged where the width does not apply: the
 * CSS sets one, an aspect-ratio may, the container stretches the field, or the style is not the measured one.
 */
export function withControlWidth(style: Styles, parent: Styles | undefined, tag: string, control: {inlineSize: number; style: Record<string, string>}): Styles {
  if (style['inline-size'] !== 'auto' || (style['aspect-ratio'] ?? 'auto') !== 'auto' || ['absolute', 'fixed'].includes(style.position) || !parent) return style;
  if (style['writing-mode'] !== 'horizontal-tb' || parent['writing-mode'] !== 'horizontal-tb' || !controlHolds(style, control.style)) return style;
  const kept = ['start', 'end', 'center', 'flex-start', 'flex-end', 'left', 'right'], self = (own: string, items: string) => String(['auto', undefined].includes(style[own]) ? parent[items] : style[own]);
  const row = ['flex', 'inline-flex'].includes(parent.display) && !String(parent['flex-direction']).startsWith('column');
  const unstretched = row || ['block', 'flow-root', 'list-item', 'inline-block', 'table-cell'].includes(parent.display)
    || (['flex', 'inline-flex'].includes(parent.display) && kept.includes(self('align-self', 'align-items')))
    || (['grid', 'inline-grid'].includes(parent.display) && kept.includes(self('justify-self', 'justify-items')));
  if (!unstretched) return style;
  let width = control.inlineSize;
  if (style['box-sizing'] !== 'border-box') {
    width -= lengths(style, ['padding-left', 'padding-right', 'border-left', 'border-right']).reduce((a, b) => a + b, 0);
    if (!(width >= 0)) return style;
  }
  const px = `${Number(width.toFixed(6))}px`;
  // In a flex row its automatic minimum is that width too. Not a textarea's, a scroll container in Chromium and WebKit
  // (minimum 0) but not in Firefox, nor that of a field with overflow or a max-width.
  const minimum = row && tag === 'input' && style['min-inline-size'] === 'auto' && style['overflow-x'] === 'visible' && style['max-inline-size'] === 'none';
  return {...style, 'inline-size': px, ...(row && style['flex-basis'] === 'auto' ? {$measuredBasis: 'true'} : {}), ...(minimum ? {'min-inline-size': px} : {})};
}

export function validateControlContract(control: any): void {
  const {inlineSize, style} = control ?? {};
  if (!control || Object.keys(control).sort().join() !== 'inlineSize,style' || typeof inlineSize !== 'number' || !(inlineSize >= 0 && inlineSize <= 1_000_000)
    || !style || typeof style !== 'object' || Array.isArray(style) || Object.values(style).some(v => typeof v !== 'string')) throw new Error('Invalid control contract: {inlineSize, style}, the style as reportControlStyles gives it');
}
