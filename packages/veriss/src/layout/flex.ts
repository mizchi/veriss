// Flex subset (css-flexbox-1). This module turns computed styles into the
// item model solved by the engine; everything it cannot describe exactly is
// Unknown (U_LAYOUT_FLEX), never a guessed violation.
//
// Container: row or column; nowrap, or wrap for rows. Items: a definite flex
// base size (0, px, or auto with a px main size; in a column also the block
// content size), grow/shrink factors, and a minimum that is explicit, zero
// (empty box or scroll container) or, for content-sized column items, the
// content size itself. Main-axis auto margins, justify-content and
// align-items/align-self (except baseline) only move items.
import { q, add, cmp, div, greatest, least, mul } from './linear.ts';
import type { Rational } from './linear.ts';
import { px } from './lengths.ts';
import type { Style } from './lengths.ts';

export type Axis = 'inline' | 'block';
export interface Distribution { lead: Rational; extra: Rational; negative: 'start' | 'same' | 'unknown' }
/** An item's measured content widths (border box). */
export interface ContentSizes { min: Rational; max: Rational }
export interface FlexItem {
  grow: Rational; shrink: Rational;
  /** Its padding and border on the main axis. */
  edges: Rational;
  autoStart: boolean; autoEnd: boolean;
  /** Outer flex base size, or 'content' for the measured block content size. */
  base: Rational | 'content';
  /** Outer minimum, or 'content': the measured block content size (equal to a 'content' base, beside another base). */
  minimum: Rational | 'content';
  /** The automatic minimum is unknown but at most the base: the item must then never shrink. */
  automaticBelowBase: boolean;
  maximum?: Rational;
  /** A vw max-width the content never reaches. */
  maxNeverCaps?: true;
  /** A px minimum below a content-sized base. */
  contentMinimum?: Rational;
  /** The base as a share of the container's content width, or its linear or math text (linearBasis; the share is 0). */
  percentBasis?: Rational; linearBasis?: string;
  /** Where the share falls below the measured minimum, the minimum is the share. */
  minimumCappedByBase?: true;
  contentBox?: boolean;
}

export const flexUnknown = (message: string): Error & { code: 'U_LAYOUT_FLEX' } => Object.assign(new Error(message), { code: 'U_LAYOUT_FLEX' as const });
function unknown(message: string): never { throw flexUnknown(message); }
const zeroLength = (value: string) => ['0', '0%'].includes(value);
const pxLength = /^\d+(?:\.\d+)?px$/;
const definite = (value: string) => /^\d/.test(value) && !value.endsWith('%');

export function validateFlexContainer(style: Style): { main: Axis; wrap: boolean } {
  const direction = style['flex-direction'];
  if (!['row', 'column'].includes(direction)) unknown(`flex-direction ${direction} reverses the item order; only row and column are modeled`);
  const main = direction === 'row' ? 'inline' : 'block';
  if (style['flex-wrap'] === 'wrap-reverse') unknown('flex-wrap: wrap-reverse is outside the subset');
  const wrap = style['flex-wrap'] === 'wrap';
  if (wrap && main === 'block') unknown('A wrapping column needs the content widths of its lines; only rows wrap in the subset');
  distribution(style['justify-content'], main);
  if (wrap && !['normal', 'stretch', 'flex-start', 'start'].includes(style['align-content'])) unknown(`align-content ${style['align-content']} on a multi-line flex container is outside the subset`);
  crossAlignment(style['align-items'], 'auto');
  return { main, wrap };
}

/**
 * justify-content as `free → {lead, extra}` multipliers: the first item is
 * offset by lead·free and every gap grows by extra·free. `negative` says how
 * the value behaves when the free space is negative (`start` or unknown).
 */
export function distribution(value: string, main: Axis, count: number = 1): Distribution {
  const n = q(count);
  switch (value) {
    case 'normal': case 'stretch': case 'flex-start': case 'start': return { lead: q(0), extra: q(0), negative: 'start' };
    case 'left': if (main !== 'inline') unknown('justify-content: left applies to rows'); return { lead: q(0), extra: q(0), negative: 'start' };
    case 'right': if (main !== 'inline') unknown('justify-content: right applies to rows'); return { lead: q(1), extra: q(0), negative: 'unknown' };
    // Negative free space: center and end align unsafely, by the same share (measured: a 240px column in 200px starts
    // at -20 centered, -40 at the end), so overflowing content goes before the start edge.
    case 'flex-end': case 'end': return { lead: q(1), extra: q(0), negative: 'same' };
    case 'center': return { lead: div(q(1), q(2)), extra: q(0), negative: 'same' };
    // A single item or negative free space falls back to flex-start (§8.2).
    case 'space-between': return count > 1 ? { lead: q(0), extra: div(q(1), q(count - 1)), negative: 'start' } : { lead: q(0), extra: q(0), negative: 'start' };
    case 'space-around': return { lead: div(q(1), q(2 * count)), extra: div(q(1), n), negative: 'unknown' };
    case 'space-evenly': return { lead: div(q(1), q(count + 1)), extra: div(q(1), q(count + 1)), negative: 'unknown' };
    default: unknown(`justify-content ${value} is outside the subset`);
  }
}

/** Cross-axis alignment: 'stretch' or the factor of the free cross space before the item. */
export function crossAlignment(alignItems: string, alignSelf: string): 'stretch' | Rational {
  const value = ['auto', 'normal'].includes(alignSelf) ? alignItems : alignSelf;
  if (['normal', 'stretch'].includes(value)) return 'stretch';
  if (['flex-start', 'start', 'self-start'].includes(value)) return q(0);
  if (value === 'center') return div(q(1), q(2));
  if (['flex-end', 'end', 'self-end'].includes(value)) return q(1);
  unknown(`align ${value} is outside the subset (baseline alignment needs font metrics)`);
}

const names = (axis: Axis) => axis === 'inline'
  ? { size: 'inline-size', min: 'min-inline-size', sides: ['left', 'right'], label: 'width', minLabel: 'min-width' }
  : { size: 'block-size', min: 'min-block-size', sides: ['top', 'bottom'], label: 'height', minLabel: 'min-height' };
const edges = (style: Style, sides: string[]) => sides.map(side => add(px(style[`padding-${side}`]), px(style[`border-${side}`]))).reduce(add, q(0));
const outer = (size: Rational, own: Rational, contentBox: boolean) => contentBox ? add(size, own) : greatest(size, own);

/** Main-axis model of one in-flow item (FlexItem). */
export function flexItem(style: Style, { empty = false, axis = 'inline', contentSizes }: { empty?: boolean; axis?: Axis; contentSizes?: ContentSizes } = {}): FlexItem {
  const n = names(axis);
  if (!/^-?\d+$/.test(String(style.order))) unknown('only integer order values are modeled');
  const [startSide, endSide] = n.sides;
  const autoStart = style[`margin-${startSide}`] === 'auto', autoEnd = style[`margin-${endSide}`] === 'auto';
  const grow = q(style['flex-grow']), shrink = q(style['flex-shrink']);
  // A percentage main size with flex-basis: auto (checklist D2) is used as the basis — a share of the container — where
  // the specified-size suggestion does not matter: the item does not shrink, or its minimum is explicit.
  // A linear length (checklist D2: calc() of px, % and viewport units, or a vw / vh length, with no min()/max()) is the
  // same: the engine evaluates it against the container's content width (linearBasis); min() / max() / clamp() piecewise.
  const linear = (v: string) => /^(?:(?:calc|min|max|clamp)\([^()]*(?:\([^()]*\)[^()]*)*\)|-?(?:\d+(?:\.\d+)?|\.\d+)(?:vw|vh))$/.test(String(v)) && !/\b(?:var|env)\(/.test(String(v));
  const shareLike = (v: string) => /^\d+(?:\.\d+)?%$/.test(String(v)) || linear(v);
  // (Whatever its shrink and minimum: the percentage branch below decides the minimum.)
  const percentSize = style['flex-basis'] === 'auto' && axis === 'inline' && shareLike(style[n.size]);
  const basis = percentSize ? style[n.size] : style['flex-basis'];
  if (percentSize) style = { ...style, [n.size]: 'auto' };
  const contentBox = style['box-sizing'] === 'content-box', own = edges(style, n.sides);
  // The automatic minimum is zero for empty boxes and scroll containers
  // (overflow other than visible/clip, §4.5); otherwise it depends on content.
  const scrollContainer = !['visible', 'clip'].includes(style['overflow-x']) || !['visible', 'clip'].includes(style['overflow-y']);
  // Size containment on the main axis (container-type: inline-size / size on a row's inline axis): the content
  // contributes nothing, so the content size and the automatic minimum are zero (CSS Containment §3.2).
  const contained = axis === 'inline' ? ['inline-size', 'size'].includes(style['container-type']) : style['container-type'] === 'size';
  // (With contain-intrinsic-width / -height the contained content size on the main axis is that length, not zero:
  // measured 30px for contain-intrinsic-height: 30px in a column in Chromium, Firefox and WebKit. Not modeled here.)
  const intrinsic = String(style[axis === 'inline' ? 'contain-intrinsic-inline-size' : 'contain-intrinsic-block-size'] ?? 'none');
  if (contained && intrinsic !== 'none') unknown(`a contained flex item with contain-intrinsic-${axis === 'inline' ? 'width' : 'height'}: ${intrinsic} is not modeled`);
  const automatic = style[n.min] === 'auto' && !empty && !scrollContainer && !contained;
  let base: Rational | 'content';
  if (zeroLength(basis)) base = q(0);
  else if (pxLength.test(basis)) base = px(basis);
  else if (basis === 'auto' && definite(style[n.size])) base = px(style[n.size]);
  else if ((basis === 'auto' || basis === 'content') && style[n.size] === 'auto' && contained) base = q(0);
  else if ((basis === 'auto' || basis === 'content') && axis === 'block' && style[n.size] === 'auto') base = 'content';
  // Content widths given by the engine (border box): the max-content width is the base (§9.2.3 C/E).
  else if ((basis === 'auto' || basis === 'content') && style[n.size] === 'auto' && contentSizes) base = contentBox ? add(contentSizes.max, mul(own, q(-1))) : contentSizes.max;
  else if (basis === 'auto' || basis === 'content') unknown(`flex-basis: ${basis} with an auto ${n.label} uses the content size; give a px ${n.label} or basis`);
  // A percentage basis is a share of the container's main size, which varies with the viewport; items are modeled with
  // constant sizes here. (A full-width slide: flex: 0 0 100% in a scrolling row.)
  // A percentage basis on an item that does not shrink (flex: 0 0 P%, or growing: 1 0 P%) on a row: its base is P% of
  // the container's content width, an affine size the engine supplies (percentBasis); its minimum is checked there
  // (it never goes below the base). A shrinking one (flex: 1 1 P%) shrinks to an explicit min-width (0 or px), or with
  // min-width auto to its automatic minimum, the min-content width the engine measured (contentSizes).
  // A percentage width (percentSize) with min-width auto: the automatic minimum is min(the content's min-content width,
  // the specified width) (§4.5), at most the base: safe while it never shrinks (automaticBelowBase). A flex-basis
  // percentage with an auto width has no specified size to cap it, so it needs the measured content (contentSizes).
  // Without an automatic minimum (a scroll container, an empty box, size containment) the minimum is its edges.
  else if (shareLike(basis) && axis === 'inline' && (cmp(shrink, q(0)) === 0 || contentSizes || !automatic || percentSize) && style[n.size] === 'auto' && (style['max-inline-size'] === 'none' || pxLength.test(String(style['max-inline-size'])))) {
    const item: Omit<FlexItem, 'minimum'> & { minimum?: Rational } = { grow, shrink, edges: own, autoStart, autoEnd, automaticBelowBase: false, base: q(0), percentBasis: linear(basis) ? q(0) : div(q(String(basis).slice(0, -1)), q(100)), ...(linear(basis) ? { linearBasis: String(basis) } : {}), contentBox };
    // A px max-width clamps the share (§9.7): the engine splits the line where the share crosses it.
    if (style['max-inline-size'] !== 'none') item.maximum = outer(px(style['max-inline-size']), own, contentBox);
    if (style[n.min] !== 'auto') item.minimum = outer(px(style[n.min]), own, contentBox);
    else if (!automatic) item.minimum = own;
    // A percentage width: min(the share, the content's min-content width capped by max-width) — the engine splits the
    // line where the share falls below the measured part (minimumCappedByBase: there the minimum is the base).
    else if (contentSizes?.min !== undefined && percentSize) {
      item.minimum = greatest(item.maximum ? least(item.maximum, contentSizes.min) : contentSizes.min, own); item.minimumCappedByBase = true;
    }
    else if (contentSizes?.min !== undefined) item.minimum = greatest(contentSizes.min, own);
    else if (percentSize) { item.minimum = own; item.automaticBelowBase = true; }
    else unknown(`The automatic minimum size of a flex item depends on its content; set ${n.minLabel}, or make it a scroll container`);
    return item as FlexItem;
  }
  else if (/%$/.test(String(basis))) unknown(`flex-basis ${basis} (a share of the container, which varies with the viewport) is outside the subset; give a px basis, or lay the items out as a grid (grid-template-columns with minmax(0, 1fr) tracks)`);
  else unknown(`flex-basis ${basis} is outside the subset`);
  // A non-auto flex-basis replaces the main size; the size still feeds the automatic minimum (the specified size
  // suggestion, §4.5), which is outside the subset. Without it the size does nothing (W_LAYOUT_DECLARATION_INERT).
  // A px basis with a px width on a row: the minimum is min(the width, the content's min-content width) (below).
  const pxBasisWidth = axis === 'inline' && pxLength.test(String(basis)) && pxLength.test(String(style[n.size]));
  if (basis !== 'auto' && style[n.size] !== 'auto' && automatic && !pxBasisWidth) unknown(`An item with both flex-basis and ${n.label} and an automatic minimum is outside the subset (the ${n.label} caps the content-based minimum); set ${n.minLabel}`);
  const common = { grow, shrink, edges: own, autoStart, autoEnd, automaticBelowBase: false };
  if (base === 'content') {
    // The block content size is both the flex base size and the automatic minimum.
    // An explicit px min-height replaces the automatic minimum (the content size, §4.5): the base is still the content
    // size, and the item may shrink below it down to that minimum (contentMinimum; the engine measures the base).
    if (!['auto', '0'].includes(style[n.min]) && !pxLength.test(String(style[n.min]))) unknown(`A content-sized item with ${n.minLabel} ${style[n.min]} is outside the subset (a px minimum only)`);
    if (style[n.min] !== 'auto') return { ...common, base: 'content', minimum: 'content', contentMinimum: outer(px(style[n.min]), own, contentBox) };
    // A scroll container has no automatic minimum (§4.5): it shrinks below its content down to its edges.
    if (scrollContainer) return { ...common, base: 'content', minimum: 'content', contentMinimum: own };
    return { ...common, base: 'content', minimum: 'content' };
  }
  const outerBase = outer(base, own, contentBox);
  const item: Omit<FlexItem, 'minimum'> & { base: Rational; minimum?: Rational } = { ...common, base: outerBase };
  // max-width on a row's main axis (px): items above it freeze there (§9.7). Others stay outside the subset.
  if (style[axis === 'inline' ? 'max-inline-size' : 'max-block-size'] !== 'none') {
    const max = style[axis === 'inline' ? 'max-inline-size' : 'max-block-size'];
    // A vw max-width on a content-sized item that does not grow: the engine's content probe has proved the content no
    // wider than that fraction of the narrowest viewport (else Unknown there), so the item never reaches it.
    const neverCaps = axis === 'inline' && /^\d+(?:\.\d+)?vw$/.test(String(max)) && contentSizes && (basis === 'auto' || basis === 'content') && style[n.size] === 'auto' && cmp(grow, q(0)) === 0;
    if (neverCaps) item.maxNeverCaps = true;
    if (!neverCaps) {
      if (axis !== 'inline' || !pxLength.test(max)) unknown(`A flex item's max size ${max} is outside the subset (px max-width on a row only)`);
      item.maximum = outer(px(max), own, contentBox);
    }
  }
  if (style[n.min] !== 'auto') item.minimum = outer(px(style[n.min]), own, contentBox);
  else if (!automatic) item.minimum = own;
  // The content-based minimum of an auto-width item: its min-content width (already capped by max-width, §4.5).
  else if (contentSizes && style[n.size] === 'auto') item.minimum = greatest(contentSizes.min, own);
  // A px width: min(the specified size suggestion, the content size suggestion), both capped by max-width (§4.5).
  else if (basis === 'auto' && contentSizes?.min !== undefined) {
    item.minimum = greatest(least(contentSizes.min, item.maximum ? least(item.maximum, item.base) : item.base), own);
  }
  // A px basis with a px width: the width is the specified size suggestion (capped by max-width), and the minimum is
  // min(it, the content's min-content width), which may exceed the base (then the item never goes below it, shrinking
  // or not). Unmeasured content is safe only where the width is at most the base and the item never shrinks.
  else if (pxBasisWidth) {
    const width = outer(px(style[n.size]), own, contentBox);
    const specified = item.maximum ? least(item.maximum, width) : width;
    if (contentSizes?.min !== undefined) item.minimum = greatest(least(contentSizes.min, specified), own);
    else if (cmp(specified, item.base) <= 0) { item.minimum = own; item.automaticBelowBase = true; }
    else unknown(`The automatic minimum of a flex item whose ${n.label} exceeds its flex-basis depends on its content; set ${n.minLabel}`);
  }
  else if (basis === 'auto') {
    // min(content size, specified size) ≤ the base: safe while it never shrinks.
    if (item.maximum !== undefined) unknown('An automatic minimum together with a max size depends on the content');
    item.minimum = own; item.automaticBelowBase = true;
  }
  // A column item with a zero or px basis and an auto height: its content's height, which the engine measures.
  else if (axis === 'block' && style[n.size] === 'auto') return { ...item, minimum: 'content' };
  else unknown(`The automatic minimum size of a flex item depends on its content; set ${n.minLabel}, or make it a scroll container`);
  return item as FlexItem;
}
