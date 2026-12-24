// E_LAYOUT_IMAGE_SIZE_UNDECLARED: an embedded image (img, an img in a picture, video) declares its size before its file
// loads: both a width and a height, or one of them and an aspect-ratio. A declaration policy judged on the computed
// style (no layout, no file size): the layout-shift checks (E_LAYOUT_IMAGE_UNRESERVED, E_LAYOUT_IMAGE_RATIO) compute
// what the load moves where the file's size is known.
//
// Declared on an axis:
// - a CSS width/height (inline-size/block-size) that is a definite length (px, vw, rem, em, calc(), …: not auto, the
//   content keywords or a wide keyword). A percentage (or a calc() with one) only where it resolves before the file
//   loads: against a containing block whose size does not follow its content (percentBasis below). A percentage
//   against a content-sized box is cyclic and behaves as auto: measured in Chromium, Firefox and WebKit, an img with
//   width: 100%; aspect-ratio: 16/9 in an inline-block is 0×0 before its file loads and 800×450 after.
// - else the width/height attribute in effect (a presentational hint: any author width/height overrides it), read by
//   HTML's rules for dimension values ('invalid' is no hint), a percentage one as a CSS percentage;
// - equal min- and max- sizes (definite lengths; measured stable in the three browsers). (contain: size with a
//   contain-intrinsic-size is stable too, but contain: size is not modeled: css.ts drops it.)
// A ratio: a CSS aspect-ratio other than auto (w / h or auto w / h), else the ratio two numeric attributes give
// (aspect-ratio: auto w / h, HTML §15.4.3), which an author aspect-ratio (auto included) overrides.
// Not declarations: srcset/sizes, contain-intrinsic-size without contain: size, object-fit, a poster, and insets (an
// img between top: 0 and bottom: 0 is stretched by Chromium and keeps its natural height in Firefox and WebKit).
//
// A value bound at run time (a dynamic attribute, a dynamic CSS value, a dynamic style on the element) may or may not
// declare the size: an image that is declared only with it is neither a pass nor an error (dynamic: true, Unknown).

import type {Styles} from '../layout/types.ts';
import type { StyledBox } from '../layout/types.ts';
const notDefinite = /^(?:auto|content|none|initial|inherit|unset|revert|revert-layer|ua|fit-content|min-content|max-content|stretch|-webkit-fill-available|-moz-available|-webkit-fit-content|-moz-fit-content|-webkit-min-content|-webkit-max-content|intrinsic|min-intrinsic)(?![-\w])/i;

const contentKeyword = /(?:min|max|fit)-content|intrinsic|available/i;

/** A size value that is not auto, a content keyword or a wide keyword (a percentage is checked by percentBasis). */
export const definiteSize = (value: string): boolean => value !== undefined && value !== null && String(value).trim() !== '' && !notDefinite.test(String(value).trim());

// --- Whether a percentage size resolves before the image loads ---------------------------------------------------
// chain: the computed styles from the root to the box (nearest last). A percentage on chain[k] resolves against its
// containing block; it is taken as definite only where that block's size provably does not follow its content.
const isGrid = (s: Styles) => ['grid', 'inline-grid'].includes(s.display) && !s.$blockFlow;
const isFlex = (s: Styles) => ['flex', 'inline-flex'].includes(s.display);
const isFixed = (s: Styles) => s.position === 'fixed' || Boolean(s.$fixed);
const set = (v: string | null | undefined) => v !== undefined && v !== null && String(v) !== 'auto';
// The nearest ancestor that can be a containing block (an inline box or display: contents is skipped: a picture).
const containerOf = (chain: Styles[], k: number) => { let i = k - 1; while (i >= 0 && ['inline', 'contents'].includes(String(chain[i].$inlineDisplay ?? chain[i].display))) i--; return i; };
// The table of a cell: past its row and row group (a table laid out as a grid has its cells as its items).
const tableOf = (chain: Styles[], j: number) => { let i = j - 1; while (i >= 0 && /^table-(?:row|row-group|header-group|footer-group)$/.test(String(chain[i].display))) i--; return i >= 0 && /^(?:inline-)?table$/.test(String(chain[i].display)) ? i : -1; };
const stretched = (own: string | null | undefined, parentDefault: string | null | undefined) => { const self = String(own ?? 'auto'); return self === 'auto' ? ['normal', 'stretch', 'legacy'].includes(String(parentDefault ?? 'normal')) : ['normal', 'stretch'].includes(self); };

// true: proved definite; false: no modeled definite basis; undefined: a basis whose content dependence is unknown.
function percentBasis(chain: Styles[], k: number, axis: string): any {
  const s = chain[k];
  // An absolutely positioned box's containing block is laid out before it (and a fixed one's is the viewport).
  if (isFixed(s) || s.position === 'absolute') return true;
  const j = containerOf(chain, k);
  if (j < 0) return true; // the root: the initial containing block
  return isGrid(chain[j]) ? tracksDefinite(chain, j, axis) : definite(chain, j, axis);
}

function definite(chain: Styles[], j: number, axis: string): any {
  const s = chain[j], value = String(s[axis === 'inline' ? 'inline-size' : 'block-size'] ?? 'auto');
  if (value !== 'auto') return definiteSize(value) && (!value.includes('%') || percentBasis(chain, j, axis));
  const [start, end] = axis === 'inline' ? ['left', 'right'] : ['top', 'bottom'];
  if (isFixed(s) || s.position === 'absolute') return set(s[start]) && set(s[end]);
  // An auto height with an aspect-ratio follows a definite width (measured stable: a 200px-wide box with
  // aspect-ratio: 1, a grid cell in 1fr columns).
  if (axis === 'block' && String(s['aspect-ratio'] ?? 'auto') !== 'auto') {
    const width: boolean = definite(chain, j, 'inline');
    if (width !== false) return width;
  }
  const p = containerOf(chain, j);
  if (axis === 'inline') {
    // A cell of a fixed-layout table: its width comes from the table's and the first row's, not its content (measured).
    const cell = String(s.display) === 'table-cell' ? tableOf(chain, j) : p >= 0 && String(chain[p]['table-layout']) === 'fixed' ? p : -1;
    if (cell >= 0) {
      const table = chain[cell];
      if (table['table-layout'] !== 'fixed') return false;
      const width: boolean = definite(chain, cell, 'inline');
      if (width !== false) return width;
      // Fixed layout with a percentage width can fill an auto-width inline-block even before the file arrives.
      // The style chain does not tell us the shrink-to-fit width of that wrapper.
      const wrapper = chain[containerOf(chain, cell)];
      if (String(table['inline-size']).includes('%') && (wrapper?.$inlineDisplay ?? wrapper?.display) === 'inline-block'
        && wrapper['inline-size'] === 'auto') return undefined;
      return false;
    }
    // (An inline-level box laid out in block flow carries its own display as $inlineDisplay: shrink-to-fit.)
    if (s.$inlineLevel || ['inline-block', 'inline-flex', 'inline-grid', 'inline-table', 'table', 'table-cell', 'inline'].includes(String(s.$inlineDisplay ?? s.display))) return false;
    if (![undefined, 'none'].includes(s.float)) return false;
    if (p < 0) return true; // the root fills the initial containing block
    const ps = chain[p];
    if (isGrid(ps)) return stretched(s['justify-self'], ps['justify-items']) && tracksDefinite(chain, p, 'inline');
    if (isFlex(ps)) {
      if (String(ps['flex-direction'] ?? 'row').startsWith('column')) return stretched(s['align-self'], ps['align-items']) && definite(chain, p, 'inline');
      // A definite flex-basis (flex: 1, flex: 0 0 200px, flex-basis: 50%): the item's width does not follow its content
      // whatever its flex-grow (a percentage-wide img adds nothing to its min-content width). An auto basis
      // (flex: auto beside text) does: measured shifting.
      const basis = String(s['flex-basis'] ?? 'auto');
      return basis !== 'auto' && definiteSize(basis) && definite(chain, p, 'inline');
    }
    return definite(chain, p, 'inline'); // a block-level box in block flow fills its containing block
  }
  if (p < 0) return false; // an auto-height root follows its content
  const ps = chain[p];
  if (isGrid(ps)) return stretched(s['align-self'], ps['align-items']) && tracksDefinite(chain, p, 'block');
  if (!isFlex(ps)) return false;
  if (!String(ps['flex-direction'] ?? 'row').startsWith('column')) return stretched(s['align-self'], ps['align-items']) && definite(chain, p, 'block');
  const height: boolean = definite(chain, p, 'block');
  if (height !== true) return height;
  // In a definite-height column, a definite basis, zero minimum and a definite (or absent) cap keep the item's
  // height independent of the image. Auto minima and content-based sizes may still depend on what loads.
  const cap = s['max-block-size'] ?? 'none';
  if (definiteSize(s['flex-basis']) && ['0', '0px'].includes(s['min-block-size']) && (cap === 'none' || definiteSize(cap))) return true;
  return undefined;
}

// The tracks of a grid (its template, else its implicit tracks) do not follow their items: fixed lengths, and
// percentages and fr where the grid's own size is definite. An auto column is the area's width only when every column
// is auto and stretched (justify-content normal or stretch; measured); an auto or content-sized row follows its items.
function tracksDefinite(chain: Styles[], j: number, axis: string): any {
  const s = chain[j];
  const template = String(s[axis === 'inline' ? 'grid-template-columns' : 'grid-template-rows'] ?? 'none');
  const tracks = trackKinds(template === 'none' ? String(s[axis === 'inline' ? 'grid-auto-columns' : 'grid-auto-rows'] ?? 'auto') : template);
  if (!tracks || !tracks.length || tracks.includes('content')) return false;
  if (tracks.includes('auto') && (axis === 'block' || tracks.some((t: string) => t !== 'auto') || !['normal', 'stretch'].includes(String(s['justify-content'] ?? 'normal')))) return false;
  return tracks.every((t: string) => t === 'fixed') || definite(chain, j, axis);
}
const kindOf = (token: string): any => {
  const t = token.trim().toLowerCase();
  if (/^-?\d*\.?\d+fr$/.test(t)) return 'fr';
  if (t === 'auto') return 'auto';
  const minmax = /^minmax\((.*)\)$/.exec(t);
  if (minmax) {
    const parts = splitTop(minmax[1], ',');
    if (parts.length !== 2) return 'content';
    const [low, high] = parts.map(kindOf);
    return high === 'fixed' && low !== 'fixed' ? 'content' : high === 'auto' ? 'content' : high;
  }
  if (!definiteSize(t) || /^fit-content\(/.test(t)) return 'content';
  return t.includes('%') ? 'percent' : 'fixed';
};
function trackKinds(list: string): any {
  const kinds = [];
  for (const token of splitTop(list, ' ')) {
    if (!token || /^\[.*\]$/.test(token)) continue; // a line name
    const repeat = /^repeat\((.*)\)$/i.exec(token);
    if (repeat) { const [, ...rest] = splitTop(repeat[1], ','); const inner: string[] = trackKinds(rest.join(',')); if (!inner) return null; kinds.push(...inner); continue; }
    if (/^subgrid$/i.test(token)) return null;
    kinds.push(kindOf(token));
  }
  return kinds;
}
function splitTop(text: string, separator: string) {
  const out = []; let depth = 0, current = '';
  for (const ch of String(text)) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (separator === ' ' ? /\s/.test(ch) : ch === separator)) { if (current.trim()) out.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/**
 * style: the box's computed style before its attributes are applied ($sources: the winning author declarations,
 *   $dynamic: those whose value is known only at run time).
 * attributes: the dimension attributes in effect ({ width, height }: a number, 'N%', 'invalid', 'dynamic' or
 *   undefined): the selected picture source's when it has either, else the img's (or video's) own.
 * context: { ancestors: [{ style }] from the root (nearest last), dynamicStyle: the element has a style bound at run time }.
 * Returns null when the size is declared, else { missing, dynamic }: missing the axes to declare (['width', 'height'],
 * ['width'] or ['height']: one axis is declared and there is no ratio), and dynamic true when a value bound at run
 * time may declare it (not decided). uncertainBasis: the declaration depends on a percentage basis the style chain
 * cannot decide. percentHeight: the missing height is a percentage (CSS or the height attribute)
 * that does not resolve in standards mode, and the width is declared or follows from a ratio; quirks mode resolves the
 * height against an ancestor with a height, so the finding holds in standards mode only.
 */
export function undeclaredImageSize(style: Styles, attributes: any, { ancestors = [], dynamicStyle = false }: { ancestors?: StyledBox[]; dynamicStyle?: boolean } = {}): any {
  let chain = null;
  const measure = (optimistic: boolean, allowUncertainBasis = false) => {
    const resolves = (axis: string) => percentBasis(chain ??= [...ancestors.map((a: StyledBox) => a.style), style], ancestors.length, axis) ?? allowUncertainBasis;
    if (optimistic && dynamicStyle) return null;
    const dynamic = (key: string) => Boolean(style.$dynamic?.some((d: any) => d.property === key));
    const authored = (key: string) => Boolean(style.$sources?.[key]);
    const length = (value: string, axis: string) => definiteSize(value) && (!String(value).includes('%') || resolves(axis));
    const axisDeclared = (key: string, attribute: string, axis: string) => {
      if (dynamic(key)) return optimistic;
      // A content-keyword min or max size (max-width: max-content, min-width: fit-content, …) is the image's natural
      // size, 0 before its file loads: that axis follows the file (measured shifting in the three browsers).
      if ([style[`min-${key}`], style[`max-${key}`]].some(v => contentKeyword.test(String(v ?? '')))) return false;
      const value = style[key];
      if (authored(key) || String(value ?? 'auto') !== 'auto') { if (length(value, axis)) return true; }
      else if (attribute === 'dynamic') { if (optimistic) return true; }
      else if (typeof attribute === 'number' || (typeof attribute === 'string' && attribute.endsWith('%') && resolves(axis))) return true;
      // Equal min- and max- lengths fix the size.
      const min = style[`min-${key}`], max = style[`max-${key}`];
      if (definiteSize(min) && String(min) === String(max) && !String(min).includes('%')) return true;
      return false;
    };
    const width = axisDeclared('inline-size', attributes?.width, 'inline');
    const height = axisDeclared('block-size', attributes?.height, 'block');
    if (width && height) return null;
    const numeric = (v: any) => (Number.isFinite(v) && v > 0) || (optimistic && v === 'dynamic');
    const ratio = (dynamic('aspect-ratio') && optimistic) || String(style['aspect-ratio'] ?? 'auto') !== 'auto' || (!authored('aspect-ratio') && numeric(attributes?.width) && numeric(attributes?.height));
    if ((width || height) && ratio) return null;
    return width ? ['height'] : height ? ['width'] : ['width', 'height'];
  };
  const missing = measure(false);
  if (!missing) return null;
  // Quirks mode resolves the percentage height; that declares the image only where the width follows it: declared (only
  // the height is missing) or from a ratio.
  const ratio = String(style['aspect-ratio'] ?? 'auto') !== 'auto' || [attributes?.width, attributes?.height].every(v => Number.isFinite(v) && v > 0);
  const percentHeight = missing.includes('height') && (missing.length === 1 || ratio) && (String(style['block-size'] ?? '').includes('%') || (typeof attributes?.height === 'string' && attributes.height.endsWith('%')));
  const dynamic = measure(true) === null;
  const uncertainBasis = !dynamic && measure(true, true) === null;
  return { missing, dynamic, ...(uncertainBasis ? { uncertainBasis } : {}), ...(percentHeight ? { percentHeight } : {}) };
}
