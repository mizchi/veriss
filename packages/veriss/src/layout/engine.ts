import { q, add, sub, mul, cmp, div, exact, number, decimal } from './linear.ts';
// A computed length written back into a style as decimal text: exact (decimal()), never the nearest double of it
// (String(number(v)) is read back by q() as a different value); with no finite decimal, Unknown.
const lengthText = (v: Rational) => { const text = decimal(v); if (text === null) throw Object.assign(new Error(`A computed length of ${exact(v)}px has no finite decimal form; laying it out exactly is not modeled`), { code: 'U_LAYOUT_GEOMETRY' }); return text; };
import type { FlexEntry, FocusState, LineItem, MediaFeature, ChildrenState, EngineOptions, StyleState, Available, Budget, ScrollbarProfile, TrackDefinition } from './types.ts';
import { scalar, width, height, sum, diff, times, evaluate, affine, sample, rectangle, clip, partition, projection, serialize } from './region.ts';
import { validateOptions } from './input.ts';
import { authoredContract } from '../authored.ts';
import { parseLayoutCSS, layoutInherited, computeStyle, inheritedRead, inheritedView, matches, px, setRootFontSize, foldScrollLengths, setSafeArea, containsFixed, fixedContainer, setUAProfile, styleEnvironment, setRegisteredProperties, animationsOf, transitionsOf, dependentProperty } from './css.ts';
import { resolveUAProfile, uaProfiles } from './ua-profile.ts';
import { parseCondition, preferenceValues, touchInput } from './conditions.ts';
import { tracks, tracks as gridTracks, place, parseAreas, expandTracks } from './grid.ts';
import { compileSelector, PARENT, dynamicAttributeTests, isDynamicAttributeValue, ignoringSiblings, placeholderField, requiredCapable, optionalDivergent, optionalDivergence, asFormField, readWriteKnown, asEditable, langMatches, directionality } from './selectors.ts';
import { selectorUsage } from './selector-usage.ts';
import { syntaxWarnings, syntaxNoteOrder, styleAttributeNoteCodes } from '../rules/syntax-notes.ts';
import { styleDeclarations } from './style-attribute.ts';
import { droppedOf, droppedPairs, droppedValue } from './dropped.ts';
import { createCssMistakes } from '../rules/css-mistakes.ts';
import { createInertDeclarations } from '../rules/inert-declarations.ts';
import { undeclaredImageSize } from '../rules/image-size-declared.ts';
import { restructuredDetail, structureWarnings } from '../rules/html-structure.ts';
// User-action and other dynamic pseudo-classes: removed from a selector to ask whether it could match in some state (F83).
const dynamicStates = /:(?:hover|focus-visible|focus-within|focus|active|target-within|target|checked|indeterminate|visited|link|any-link|open|closed|popover-open|modal|playing|paused|user-invalid|user-valid|invalid|valid|placeholder-shown|autofill|-webkit-autofill|enabled|disabled|read-only|read-write|required|optional|default|in-range|out-of-range|empty|state\([^)]*\))(?![\w-])/gi;
import { selectorScope } from './selector-scope.ts';
import { placeholderRules, placeholderTags, paintsOnly } from './placeholders.ts';
import { customValue } from './variables.ts';
import type { PlacementFacts } from '../layout-contracts.ts';
import { viewportFont, zoomShortfall } from './zoom-font.ts';
import { leadingInset, isViewportSpacing, linearLength, isSpacing, spacing, positiveSpacing } from './lengths.ts';
import { gapSize, trackArea, trackSlice, inheritTracks } from './subgrid.ts';
import { autoSharesDiffer, autoTableColumns, autoTableMaxContent, clampPercents } from './auto-table.ts';
import { scrollbarFrames } from './scrollbars.ts';
import {absoluteOrigin, absoluteMarginText, insetLength} from './positioned.ts';
import {easedFrames} from './animation-extremes.ts';
// The rounding a layout may accumulate past the exact model (see obligation): 1/16px, four 1/64px units, about four 1/60px.
const LAYOUT_ROUNDING = scalar('0.0625');
import {textFontMismatch, fontFaceMismatch, textBrowserMismatch, textLinesMismatch, wrappingMismatch, textLangMismatch, fittingLength, fittingLines, strutFromText, contractForEngine} from './text-font.ts';
import { controlStyle, isSizedField, nativeLookKeys, withControlWidth } from './control-contract.ts';
import {strictLineBreakIssue, autospaceIssue} from '../text.ts';
// The characters of dynamic text bounded by max-length alone (as the adapters measure it).
const printableASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
import {validateFlexContainer, flexItem, crossAlignment, distribution, flexUnknown} from './flex.ts';
import {judgeIntegrity, intersect, subtract } from './integrity.ts';
import { judgeOverhangs, SCROLL_GROWTH_TOLERANCE } from './overhang.ts';
import {judgeAccessibility, judgeContrastUnplaced, accessibilityRules, accessibilityProfiles, ruleTier, paintFacts} from './accessibility.ts';
import {fact, sizeChain, sizeProperties, trackProperties, contractFact, explanation} from './explain.ts';
import {phrasingTags} from '../tree.ts';
import type {Region, Expression, Point} from './region.ts';
import type {Rational} from './linear.ts';
import type {Styles, Box, Row, Finding} from './types.ts';
import type { Ancestor, Decl, Paint, Piece, Rule, RuleContext, Selector, Sides, Sized, StyledBox } from './types.ts';
import type { Constraint, SerializedExpression } from './region.ts';
import type { FlexItem } from './flex.ts';
import type { Axes } from './positioned.ts';
import type { CssNote, SizeRow } from './types.ts';
import type { Cover, FontFace, SelectorPart, Strut } from './types.ts';
import type { BoundsPiece } from './types.ts';

const zero = q(0), one = q(1), minusOne = q(-1);
const contentSizedColumns = (columns: string) => columns === 'none' || /\b(?:auto|min-content|max-content|fit-content)\b/.test(columns)
  || /(?:^|[\s(,])\d*\.?\d+fr\b/.test(columns.replace(/minmax\([^,()]+,\s*\d*\.?\d+fr\s*\)/g, ''));
const nativeLookDropped = (style: Styles) => nativeLookKeys.some(key => style.$sources?.[key]);
const buttonLikeBox = (box: Box) => box.tag === 'button' || (box.tag === 'input' && ['button', 'submit', 'reset'].includes(box.inputType!));
// Whether a box's known content height may exceed its content's: declared, raised by min-height, an aspect-ratio or size
// containment, or stretched by a grid area or a flex line (another item may make it taller). An auto-height child in
// block flow is in a row of its own, sized by its content.
// The declarations that make a box lay out otherwise as the only item of a grid cell than as a box in block flow: it would
// not be as wide as the cell (blockified, aligned, placed elsewhere, out of flow). Empty where it fills the cell as it
// fills its block.
export function gridItemDiffers(style: Styles, display: string): string[] {
  const out = [];
  if (!['block', 'flow-root', 'flex', 'grid'].includes(display)) out.push(`display: ${display}`);
  if (!['static', 'relative'].includes(String(style.position))) out.push(`position: ${style.position}`);
  if (String(style.float ?? 'none') !== 'none') out.push(`float: ${style.float}`);
  for (const key of ['grid-row', 'grid-column']) if (String(style[key] ?? 'auto') !== 'auto') out.push(`${key}: ${style[key]}`);
  if (String(style.order ?? '0') !== '0') out.push(`order: ${style.order}`);
  if (!['auto', 'normal', 'stretch'].includes(String(style['justify-self'] ?? 'auto'))) out.push(`justify-self: ${style['justify-self']}`);
  for (const key of ['margin-left', 'margin-right']) if (style[key] === 'auto') out.push(`${key}: auto`);
  // (No browser drew an aspect-ratio otherwise in a cell where it was measured, e2e/layout-component-summary-slot: kept.)
  if (String(style['aspect-ratio'] ?? 'auto') !== 'auto') out.push(`aspect-ratio: ${style['aspect-ratio']}`);
  return out;
}
const mayExceedContent = (style: Styles, available: Available, knownBlock: Expression | null) => Boolean(knownBlock) && (!available.blockFlowChild || style['block-size'] !== 'auto' || !['auto', '0', '0px'].includes(String(style['min-block-size'] ?? 'auto')) || String(style['aspect-ratio'] ?? 'auto') !== 'auto' || style['container-type'] === 'size');
// Grid items that do not stretch like a block under justify-self: normal (replaced elements and form fields). A <button>
// stretches as a block does (measured in Chromium, Firefox and WebKit), but a block button centres its content vertically
// ($buttonCentre), which the negative-margin path below does not handle: only a flex or grid button takes it.
const negativeMarginReplaced = new Set(['img', 'svg', 'video', 'audio', 'canvas', 'iframe', 'embed', 'object', 'input', 'select', 'textarea', 'meter', 'progress']);
// An absolutely positioned box with both insets of an axis auto: it sits at its static position on that axis.
const staticAxis = (style: Styles) => ['left', 'right'].every(side => [undefined, 'auto'].includes(style[side])) || ['top', 'bottom'].every(side => [undefined, 'auto'].includes(style[side]));
const total = (values: Expression[]) => values.reduce(sum, scalar(0));
const trackStart = (values: Expression[],gap: Expression,index: number) => sum(total(values.slice(0,index)),times(gap,q(index)));
// A box painted with the in-flow inline content of its stacking context (CSS 2 Appendix E step 7), atomically and in
// tree order, rather than as a block whose background paints first (step 4): a flex or grid item (they paint like
// inline blocks), or an inline-level box. Measured in Chromium, Firefox and WebKit (e2e/layout-in-flow-paint-order).
const paintsInline = (style: Styles, parents: Ancestor[]) => {
  if (['absolute', 'fixed'].includes(style.position) || style.$fixed) return false;
  const parent = parents.at(-1)?.style;
  return Boolean(style.$inlineLevel) || (Boolean(parent) && !parent!.$blockFlow && ['flex', 'inline-flex', 'grid', 'inline-grid'].includes(String(parent!.display)));
};
// Visually hidden (the "sr-only" pattern): clipped to nothing, or a box of at most 1px that hides its overflow. Its
// content is meant not to be seen, so it is not judged for fit or clipping.
const visuallyHiddenStyle = (style: Styles) => style['clip-path'] === 'empty' || style.clip === 'empty' || (['hidden', 'clip'].includes(style['overflow-x']) && /^\d+(?:\.\d+)?px$/.test(String(style['block-size'])) && Number(String(style['block-size']).slice(0, -2)) <= 1);
const offset = (origin: Axes | null | undefined,inline: Expression,block: Expression) => origin ? {inline:sum(origin.inline,inline),block:sum(origin.block,block)} : null;
const inlineFeature = (feature: string) => ['width', 'inline-size'].includes(feature);
const constantOf = (e: Expression) => cmp(e.x, zero) === 0 && cmp(e.y, zero) === 0;
const isZero = (e: Expression) => constantOf(e) && cmp(e.b, zero) === 0;
const spacingProperties = ['row-gap', 'column-gap', ...['top', 'right', 'bottom', 'left'].flatMap(side => [`padding-${side}`, `margin-${side}`])];
const compare = (value: number, relation: string) => relation === '>=' ? value >= 0 : relation === '>' ? value > 0 : relation === '<=' ? value <= 0 : relation === '<' ? value < 0 : value === 0;
// Lengths as affine functions of the viewport (W, H): px, % of the containing size, vw, vh, vmin, vmax, rem (the
// html root's px font-size), em (the element's px font-size), and calc() with + − × ÷ and min()/max()/clamp().
// vmin/vmax and min()/max() split the region where their arguments cross; each piece is {region, value}.
const unitContext: { rootFontSize: Rational | null; heightKnown: boolean } = { rootFontSize: null, heightKnown: false };
let uaEngine: any; // the engine of the ua option's profile (set per analysis, like the UA profile in css.ts)
let uaResolved: any; // the ua option's profile itself
function lengthPieces(value: string, parent: Expression | null | undefined, region: Region, style: Styles, signed = false) {
  const text = String(value).trim().toLowerCase();
  let i = 0;
  const fail = () => { throw new Error(`Unsupported CSS length: ${value}`); };
  const space = () => { while (/\s/.test(text[i] ?? '')) i++; };
  // A value is a list of pieces; `number` marks a unitless factor.
  const constant = (v: Expression, number = false) => [{ region, value: v, number }];
  // A piece's region is the base region or a sub-region of it; meeting the base keeps the other side as it is.
  const meet = (a: Region, b: Region) => a === region ? b : b === region ? a : a === b ? a : intersect(a, b);
  const combine = (a: Piece[], b: Piece[], f: any) => a.flatMap((x: Piece) => b.flatMap((y: Piece) => { const r = x.region && y.region ? meet(x.region, y.region) : x.region ?? y.region; return r || (x.region === null && y.region === null) ? [{ region: r ?? null, ...f(x, y) }] : []; }));
  // (A number beside a length is invalid: min(0, 50%), whose 0 has no unit.)
  const pick = (list: Piece[][], larger: boolean) => list.reduce((acc: Piece[], next: Piece[]) => combine(acc, next, (x: Piece, y: Piece) => { if (x.number !== y.number) fail(); return { value: null, both: [x.value, y.value], number: x.number }; }).flatMap((entry: any) => {
    if (entry.both === undefined) return [entry];
    const [a, b] = entry.both;
    if (!entry.region) { const d = diff(a, b); if (cmp(d.x, zero) || cmp(d.y, zero)) fail(); return [{ region: null, value: (cmp(d.b, zero) >= 0) === larger ? a : b, number: entry.number }]; }
    const p = partition(entry.region, diff(a, b), '>=');
    return [...p.yes.map(r => ({ region: r, value: larger ? a : b, number: entry.number })), ...p.no.map(r => ({ region: r, value: larger ? b : a, number: entry.number }))];
  }));
  const unit = (n: string, u: string) => {
    const k = div(q(n), q(100));
    if (u === '') return constant(scalar(q(n)), true);
    if (u === 'px') return constant(scalar(q(n)));
    if (u === '%') { if (!parent) fail(); return constant(times(parent!, k)); }
    if (u === 'vw') return constant(times(width, k));
    if (['vh', 'vmin', 'vmax'].includes(u) && !unitContext.heightKnown) throw new Error(`${value}: viewport-height units need a viewport height range`);
    if (u === 'vh') return constant(times(height, k));
    // (Of the scaled sides: a negative factor reverses which is the larger.)
    if (u === 'vmin' || u === 'vmax') return pick([constant(times(width, k)), constant(times(height, k))], (u === 'vmax') === (cmp(k, zero) >= 0));
    if (u === 'rem') { if (!unitContext.rootFontSize) throw new Error(`${value}: rem needs the html root with a px font-size in the analysed tree`); return constant(scalar(mul(q(n), unitContext.rootFontSize))); }
    if (u === 'em') { if (!/^\d+(?:\.\d{1,20})?px$/.test(style?.['font-size'] ?? '')) throw new Error(`${value}: em needs a px font-size`); return constant(scalar(mul(q(n), px(style['font-size'])))); }
    fail();
  };
  const primary = (): any => {
    space();
    const fn = /^(calc|min|max|clamp)\(/.exec(text.slice(i));
    if (fn) {
      i += fn[0].length; const args = [sumExpr()]; space();
      while (text[i] === ',') { i++; args.push(sumExpr()); space(); }
      if (text[i++] !== ')') fail();
      if (fn[1] === 'calc') { if (args.length !== 1) fail(); return args[0]; }
      if (fn[1] === 'clamp') { if (args.length !== 3) fail(); return pick([args[0], pick([args[1], args[2]], false)], true); }
      return pick(args, fn[1] === 'max');
    }
    if (text[i] === '(') { i++; const v: Piece[] = sumExpr(); space(); if (text[i++] !== ')') fail(); return v; }
    const inset = leadingInset(text.slice(i));
    if (inset) { i += inset.length; return constant(scalar(px(inset))); }
    // s/l/d viewport units (small, large, dynamic) equal the v units in the static viewport the options declare
    // (browser UI that resizes the viewport, such as a mobile toolbar, is not modeled).
    const m = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px|%|[sld]?(?:vw|vh|vmin|vmax)|rem|em)?/.exec(text.slice(i));
    if (!m) fail();
    i += m![0].length;
    return unit(m![1].replace(/^\+/, '').replace(/^(-?)\./, '$10.'), (m![2] ?? '').replace(/^[sld](?=v)/, ''));
  };
  const product = (): Piece<Expression>[] => {
    let left: Piece[] = primary();
    for (;;) {
      space(); const op = text[i];
      if (op !== '*' && op !== '/') return left;
      i++; const right = primary();
      left = combine(left, right, (x: Piece, y: Piece) => {
        if (op === '/') { if (!y.number || cmp(y.value.b, zero) === 0) fail(); return { value: times(x.value, div(one, y.value.b)), number: x.number }; }
        if (x.number) return { value: times(y.value, x.value.b), number: y.number };
        if (y.number) return { value: times(x.value, y.value.b), number: false };
        return fail();
      });
    }
  };
  const sumExpr = (): any => {
    let left: Piece[] = product();
    for (;;) {
      space(); const op = text[i];
      if (op !== '+' && op !== '-') return left;
      // (Invalid without white space on both sides, also where a var() brought the operator; browsers differ on 1px +(2px).)
      if (!/^\s[+-]\s$/.test(text.slice(i - 1, i + 2))) fail();
      i++; const right = product();
      left = combine(left, right, (x: Piece, y: Piece) => { if (x.number !== y.number) fail(); return { value: op === '+' ? sum(x.value, y.value) : diff(x.value, y.value), number: x.number }; });
    }
  };
  const out = sumExpr(); space();
  if (i !== text.length || out.some((piece: Piece) => piece.number && text !== '0')) fail();
  if (signed) return out;
  // A size is never negative: the top-level result clamps at 0 (CSS Values 4 §10.12), splitting where it crosses 0.
  return out.flatMap((piece: any) => {
    if (!piece.region) return [{ region: null, value: cmp(piece.value.b, zero) < 0 && !cmp(piece.value.x, zero) && !cmp(piece.value.y, zero) ? scalar(zero) : piece.value }];
    const p = partition(piece.region, piece.value, '>=');
    return [...p.yes.map(r => ({ region: r, value: piece.value })), ...p.no.map(r => ({ region: r, value: scalar(zero) }))];
  });
}
// Where a box's layout start differs between two layouts of the same page: rows of the same path are compared on
// the intersection of their condition regions (and `within`), at its vertices (an affine difference vanishes on a
// convex region exactly when it vanishes there). Returns the first change per path, or null when a compared row has
// no layout rectangle.
function layoutStartMoves(before: any[], after: any[], keep: (row: Row) => boolean = () => true, within: any = null) {
  const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
  const r = (v: string | undefined) => { const [n, d = '1'] = String(v ?? '0').split('/'); return div(q(n), q(d)); };
  const at = (a: SerializedExpression, w: Rational, h: Rational) => add(add(r(a.constant), mul(r(a.coefficient), w)), mul(r(a.heightCoefficient), h));
  const rows = before.filter(keep), others = after.filter(keep);
  const undecided = [...rows, ...others].find(row => !rect(row) || !row.$shown?.region);
  if (undecided) return { undecided };
  const moves: { row: SizeRow; shared: Region; field: string; v: Point; delta: Rational }[] = [];
  for (const row of rows) for (const other of others.filter(o => o.path === row.path)) {
    if (moves.some(m => m.row.path === row.path)) break;
    for (const limit of within ?? [null]) {
      const both = intersect(row.$shown.region, other.$shown.region), shared = both && (limit ? intersect(both, limit) : both);
      if (!shared) continue;
      const change = ['inlineStart', 'blockStart'].flatMap(field => shared.vertices.map((v: Point) => ({ field, v, delta: sub(at(rect(other)[field], v.x, v.y), at(rect(row)[field], v.x, v.y)) })).filter((c: { field: string; v: Point; delta: Rational }) => cmp(c.delta, zero) !== 0).slice(0, 1))[0];
      if (change) { moves.push({ row, shared, ...change }); break; }
    }
  }
  return { moves };
}
// Chromium scores shifts on quantised geometry (measured with tools/shift-eval): layout positions are LayoutUnits
// (1/64 px), and the impact region is made of the enclosing integer-pixel rectangles of the moved boxes. A bound from
// exact positions covers both: each rectangle is widened to integer pixels, and a move is widened by 1/64 px unless its
// ends are already in LayoutUnits (rounding each end by at most 1/128 px changes the move by at most 1/64 px).
const enclose = (c: { x: number; y: number; w: number; h: number; }, W: number, H: number) => [Math.max(0, Math.floor(c.x)), Math.max(0, Math.floor(c.y)), Math.min(W, Math.ceil(c.x + c.w)), Math.min(H, Math.ceil(c.y + c.h))];
const quantisedMove = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const move = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return move === 0 || [a.x, a.y, b.x, b.y].every(v => Number.isInteger(v * 64)) ? move : move + 1 / 64;
};
// An upper bound of the Layout Instability score of one change (a frame), at viewport point p = {x: W, y: H}:
// impact fraction (the union of every moved box's before and after layout rectangles, inside the viewport, over the
// viewport area) × distance fraction (the largest horizontal or vertical move over max(W, H)). Every moved layout box
// is counted, a superset of the boxes Chromium counts (those it paints), so both factors only grow: the result bounds
// the browser's score of that frame from above (initial scroll position).
function shiftScoreBound(before: any[], after: any[], keep: (() => boolean) | ((row: Row) => boolean), p: Point) {
  const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
  const r = (v: string | undefined) => { const [n, d = '1'] = String(v ?? '0').split('/'); return Number(n) / Number(d); };
  const W = Number(exact(p.x).split('/').reduce(((n: any, d: any) => n / d) as any)), H = Number(exact(p.y).split('/').reduce(((n: any, d: any) => n / d) as any));
  if (!(W > 0 && H > 0)) return null;
  const at = (a: SerializedExpression) => r(a.constant) + r(a.coefficient) * W + r(a.heightCoefficient) * H;
  const inside = (row: Row) => row.$shown?.region && row.$shown.region.constraints.every((c: Constraint) => cmp(evaluate(c.slack, p), zero) >= 0);
  const box = (row: Row) => { const b = rect(row); return b && { x: at(b.inlineStart), y: at(b.blockStart), w: at(b.inlineSize), h: at(b.blockSize) }; };
  const pieces = []; let distance = 0;
  for (const row of before.filter(row => keep(row) && inside(row))) {
    const other = after.find(o => o.path === row.path && keep(o) && inside(o));
    if (!other) continue;
    const a = box(row), b = box(other);
    if (!a || !b) return null;
    const move = quantisedMove(a, b);
    if (move === 0) continue;
    distance = Math.max(distance, move);
    for (const c of [a, b]) { const [x0, y0, x1, y1] = enclose(c, W, H); if (x1 > x0 && y1 > y0) pieces.push([x0, y0, x1, y1]); }
  }
  if (!pieces.length) return 0;
  // Union area by coordinate compression (few rectangles).
  const xs = [...new Set(pieces.flatMap(q => [q[0], q[2]]))].sort((m, n) => m - n), ys = [...new Set(pieces.flatMap(q => [q[1], q[3]]))].sort((m, n) => m - n);
  let area = 0;
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) if (pieces.some(q => q[0] <= xs[i] && q[2] >= xs[i + 1] && q[1] <= ys[j] && q[3] >= ys[j + 1])) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
  return (area / (W * H)) * (distance / Math.max(W, H));
}
// A bound of the Layout Instability score summed over the frames of one continuous change from layout `before` to
// layout `after`, assuming every box moves monotonically between them (premise recorded with the result): each frame's
// unstable area lies in the hull of a moved box's two rectangles, and the frames' largest moves add up to at most the
// sum of every moved box's whole move. Returns {impact, distance} fractions, or null without layout rectangles.
function sweptBound(before: any[], after: any[], p: Point) {
  const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
  const r = (v: string | undefined) => { const [n, d = '1'] = String(v ?? '0').split('/'); return Number(n) / Number(d); };
  const W = Number(exact(p.x).split('/').reduce(((n: any, d: any) => n / d) as any)), H = Number(exact(p.y).split('/').reduce(((n: any, d: any) => n / d) as any));
  if (!(W > 0 && H > 0)) return null;
  const at = (a: SerializedExpression) => r(a.constant) + r(a.coefficient) * W + r(a.heightCoefficient) * H;
  const inside = (row: Row) => row.$shown?.region && row.$shown.region.constraints.every((c: Constraint) => cmp(evaluate(c.slack, p), zero) >= 0);
  const box = (row: Row) => { const b = rect(row); return b && { x: at(b.inlineStart), y: at(b.blockStart), w: at(b.inlineSize), h: at(b.blockSize) }; };
  const pieces = []; let moves = 0;
  for (const row of before.filter(inside)) {
    const other = after.find(o => o.path === row.path && inside(o));
    if (!other) continue;
    const a = box(row), b = box(other);
    if (!a || !b) return null;
    const move = quantisedMove(a, b);
    if (move === 0) continue;
    moves += move;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    const [x0, y0, x1, y1] = enclose({ x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }, W, H);
    if (x1 > x0 && y1 > y0) pieces.push([x0, y0, x1, y1]);
  }
  const xs = [...new Set(pieces.flatMap(q => [q[0], q[2]]))].sort((m, n) => m - n), ys = [...new Set(pieces.flatMap(q => [q[1], q[3]]))].sort((m, n) => m - n);
  let area = 0;
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) if (pieces.some(q => q[0] <= xs[i] && q[2] >= xs[i + 1] && q[1] <= ys[j] && q[3] >= ys[j + 1])) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
  return { impact: area / (W * H), distance: moves / Math.max(W, H) };
}
function length(value: string, parent: Expression | undefined, style: Styles) {
  if (/^\d+(?:\.\d+)?%$/.test(value) && !parent) throw new Error('Percentage block size needs a definite containing size; intrinsic percentage cycles are not modeled');
  const pieces = lengthPieces(value, parent, (null)!, style);
  return pieces[0].value;
}

// A report's status: Unknown where anything is Unknown, except that a decided violation of a declaration rule (an
// image whose size is not declared, which holds whatever the layout around it is) makes it violated with its Unknowns
// kept. So whether the geometry is complete is read from the Unknown diagnostics (hasUnknown), not from the status.
// A constraint the author wrote that does not parse, or that two sources state differently, is decided from the source.
const DECLARATION_VIOLATIONS = new Set(['E_HTML_QUIRKS_MODE', 'E_LAYOUT_IMAGE_SIZE_UNDECLARED', 'E_LAYOUT_IMAGE_UNRESERVED', 'E_CONTRACT_SYNTAX', 'E_CONTRACT_CONFLICT']);
export const hasUnknown = (diagnostics: any): any => diagnostics.some((d: Finding) => d.severity === 'unknown');
export const reportStatus = (diagnostics: any): string => diagnostics.some((d: Finding) => d.severity === 'error' && DECLARATION_VIOLATIONS.has(d.code)) ? 'violated' : hasUnknown(diagnostics) ? 'unknown' : diagnostics.length ? 'violated' : 'verified';

// `preferences` (internal) names non-default user preferences, e.g. 'prefers-color-scheme:dark'.
// Writes to the analysis's Maps and Sets, counted so a measurement that writes is not reused (see solve).
let collectionWrites = 0;
class WriteCountedMap extends Map { set(key: string, value: any) { collectionWrites++; return super.set(key, value); } delete(key: any) { collectionWrites++; return super.delete(key); } }
class WriteCountedSet extends Set { add(value: string) { collectionWrites++; return super.add(value); } delete(value: any) { collectionWrites++; return super.delete(value); } }

// The page's sheets parsed once per text: a caller analyses one page many times (states, scrollbar profiles, the corners
// of intrinsicChecked, re-layouts, tools that take a box out and analyse again), and parsing was a tenth of that. Kept:
// the result and the diagnostics the parse reported, which each caller gets again in the same order. The parse reads
// nothing but its arguments. What an analysis changes is copied: the rules list (rules attached to elements are added to
// it) and the keyframe frames (@starting-style adds its own); the layer name of each rule is set here, once.
// (Not parseLayoutCSS itself: its other callers, the attribute and keyframe rules below, change the rules they get.)
const parsedSheets = new Map(), PARSED_SHEETS = 32;
function parseSheets(sources: { css: string; file: string; kind: string; treeScope?: number }[], diagnostic: any, options: { shorthandConflicts?: string; }): ReturnType<typeof parseLayoutCSS> {
  const key = JSON.stringify([sources, options]);
  let kept = parsedSheets.get(key);
  if (kept) parsedSheets.delete(key);
  else {
    const calls: any[][] = [];
    let result;
    try { result = parseLayoutCSS(sources, (...args: any[]) => { calls.push(args); }, options); }
    catch (error) { for (const args of calls) diagnostic(...args); throw error; }
    for (const rule of result.rules) rule.layerName = rule.layer === null ? undefined : result.layers[rule.layer];
    kept = { result, calls };
    if (parsedSheets.size >= PARSED_SHEETS) parsedSheets.delete(parsedSheets.keys().next().value);
  }
  parsedSheets.set(key, kept);
  for (const args of kept.calls) diagnostic(...args);
  return { ...kept.result, rules: [...kept.result.rules], ...(kept.result.keyframeFrames ? { keyframeFrames: new Map(kept.result.keyframeFrames) } : {}) };
}
export function analyzeBoxTree(root: Box, options: EngineOptions, scrollbarProfile: ScrollbarProfile | undefined, budget: Budget, inlineSheets: any[]=[], inputDiagnostics: Finding[]=[], preferences: string[]=[]): any {
  // A hovered re-layout (hover-at:<path>) still needs its own untransformed re-layout, so it keeps a pristine copy.
  const hovered = preferences.find((p: string) => p.startsWith('hover-at:'))?.slice(9);
  // A pressed re-layout (active-at:<path>, with hover-at for a pointer press): the box and its ancestors match :active.
  const pressed = preferences.find((p: string) => p.startsWith('active-at:'))?.slice(10);
  // In a state re-layout (hovered or pressed) the checks that compare against other layouts are not run again.
  const relayout = hovered ?? pressed;
  const carouselIn = (box: Box) => /^carousel$/i.test(String(box.aria?.['aria-roledescription'] ?? '').trim()) || (box.children ?? []).some(carouselIn);
  // Each re-layout below gets its own copy of it: analyzeBoxTree writes into the tree it is given (layout contracts,
  // parent links), so a second re-layout from one shared copy found the first one's contracts already set.
  // (overflow: an absolute box hanging out of its containing block inside a scroll container is judged at scroll offset 0.)
  const overflowIn = (box: Box) => /overflow/i.test(String(box.inlineStyle ?? '')) || (box.children ?? []).some(overflowIn);
  const pristine = (options.accessibility || options.integrity || /:hover|:active|@(?:-webkit-)?keyframes|@starting-style|overflow/i.test(String(options.css ?? '')) || inlineSheets.length || carouselIn(root) || overflowIn(root)) && preferences.every((p: string) => p.startsWith('hover-at:')) ? structuredClone(root) : null;
  // The untransformed re-layout (CSS transforms removed): the layout boxes, which is what a layout shift compares.
  const untransformed = preferences.includes('untransformed');
  let sawTransform = false;
  // Whether a layout took a text's intrinsic size that a browser may take less of (intrinsicLow): the caller then lays the
  // page out again at the least sizes (analyzeInput).
  // (Whose contracts it took, by selector, so that the caller can also lower each one alone: a size shared out between items, a grid's
  // free space, moves one item by another's intrinsic size.)
  let intrinsicDepends = false;
  const intrinsicTaken = new WriteCountedSet();
  // (A wrapping flex container whose items took one: where an item breaks onto the next line moves the others, in no
  // one direction, so the caller leaves its layout Unknown.)
  let intrinsicReads = 0;
  const intrinsicWrapped = new WriteCountedSet();
  const intrinsicRead = (box: Box) => { if (box?.contract?.intrinsicLow) { intrinsicDepends = true; intrinsicReads++; if (box.contractSelector) intrinsicTaken.add(box.contractSelector.replace(/ text \d+$/, '')); } };
  // A re-layout of this tree (a state, a frame, a scroll offset, a slide) that took one makes this layout depend on it too.
  const relayoutTree = (...args: any[]) => { const report: any = analyzeBoxTree(...(args as [any, any, any, any])); if (report.$intrinsicDepends) { intrinsicDepends = true; intrinsicReads++; for (const c of report.$intrinsicTaken ?? []) intrinsicTaken.add(c); for (const p of report.$intrinsicWrapped ?? []) intrinsicWrapped.add(p); } for (const [name, read] of Object.entries<{ layout: boolean }>(report.inheritedReads ?? {})) inheritedReads.set(name, Boolean(inheritedReads.get(name)) || read.layout); return report; };
  // The component roots' host constraints (authored), reported for the adapter that places the component.
  let authoredHosts;
  // (customContext: the custom-property environments the body and the placeholders give what is in them, by path;
  // inheritedReads: the custom properties the boxes below the body read from it, with whether any moves a box.)
  let placement: PlacementFacts | undefined;
  const customContext = new Map<string, Map<string, any>>(), inheritedReads = new Map<string, boolean>();
  const paintContext = new WriteCountedMap(), inheritedContext = new WriteCountedMap(), layoutWarnings: Finding[] = [], generatedTexts: { path: string; box: string; kind: string; text: string; selector?: string }[] = [], textFonts = new WriteCountedMap(), controlStyles = new WriteCountedMap(), transitionSizes: any[] = [], trustedImageAttributes = new WriteCountedSet();
  // Aligned boxes laid out from the start edge until their content height is known (finish shifts their descendants).
  const deferredAligns: Map<any, any> = new WriteCountedMap();
  // Checklist E1: whether the page fits the viewport and whether it overflows it somewhere in the viewport range, and
  // whether html keeps a scrollbar gutter either way (scrollbar-gutter: stable, overflow-y: scroll) or never shows one
  // (overflow-y: hidden or clip).
  let pageScroll: any;
  // An inline replaced box alone on its line (lineBox below): the margins that place it in its line box, by path.
  const lineBoxes = new WriteCountedMap();
  // A grid with no explicit columns whose implicit column could not be sized: the Unknown it raised (by box).
  const implicitColumnUnknowns = new WeakMap();
  const animated: StyledBox[] = []; // boxes with a running animation whose keyframes lay out: {box, region, name}
  const domain = validateOptions(options), block = options.block ?? Boolean(options.viewport.height);
  const component = options.name ?? 'Document';
  const h = options.viewport.height ?? { min: 0, max: 0 };
  const initial = rectangle(domain, { min: q(h.min), max: q(h.max) });
  const diagnostics = [...inputDiagnostics], findings: Finding[] = [], checks: any[] = [], policies: any[] = [], sizes: any[] = [], queries: any[] = [], queryFacts: ({ condition: RuleContext; target: string | undefined; box: string; matched: boolean; region: Region })[] = [], sourceUse = new WriteCountedMap(), subgrids: any[] = [], scrollbars: any[] = [], invalidSubstitutions: any[] = [];
  // Live geometry and waived obligations for the opt-in integrity rules.
  const geometry: Row[] = [], waived: any[] = [], overhangs: any[] = [];
  // Paint facts of the options.ancestors chain (html, body, …) for the accessibility rules.
  let ancestorPaint: any[] = [];
  let work = 0, readingStyles = false;
  // The style stage's walk knows no container's size: the container queries it met, and those it takes to match.
  const unmeasuredQueries = new Set<RuleContext>(); let takenToMatch: ReadonlySet<RuleContext> = new Set();
  // Every layout using the same budget contributes to the breakdown, including earlier profiles and relayouts.
  const charged = budget?.work ?? { total: 0, byKind: new Map(), styleByBox: new Map() };
  if (budget) budget.work = charged;
  const workReport = () => ({ total: charged.total, byKind: Object.fromEntries([...charged.byKind].sort((a, b) => b[1] - a[1])),
    styleMatchingByBox: [...charged.styleByBox].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([box, units]) => ({ box, units })) });
  const spend = (count = 1, kind = 'other', box?: Box) => {
    work += count;
    if (!readingStyles) {
      charged.total += count;
      charged.byKind.set(kind, (charged.byKind.get(kind) ?? 0) + count);
      if (box !== undefined) charged.styleByBox.set(box, (charged.styleByBox.get(box) ?? 0) + count);
    }
    if(budget) {budget.remaining-=count;if(budget.remaining<0) throw Object.assign(new Error('Combined layout analysis work limit exceeded'),{code:'U_LAYOUT_LIMIT',work:workReport()});}
    if (work > 2_000_000) throw Object.assign(new Error('Layout analysis work limit exceeded'),{code:'U_LAYOUT_LIMIT',work:workReport()});
  };
  const spendVariables = (count: number) => spend(count, 'custom properties');
  const unknown = (code: string, message: string, line?: number, box?: Box, file = options.cssFile ?? '<css>') => diagnostics.push({ code, severity: 'unknown', message, ...(line ? { css: { file, line } } : {}), ...(box ? { box: box.label, path: box.path, source: box.source } : {}) });
  const ranges = (region: Region) => ({ range: projection(region, 'x'), ...(block ? { heightRange: projection(region, 'y'), region: serialize(region) } : {}) });
  const issue = (code: string, message: string, box: Box, region: Region, axis?: string) => diagnostics.push({ code, severity: 'error', message, box: box.label, path: box.path, source: box.source, ...(axis ? { axis } : {}), ...ranges(region) });
  const subgridError = (message: string, box: Box, region: Region, axis: string | string[]) => Object.assign(new Error(message), { code: 'U_LAYOUT_SUBGRID', box, region, axis });
  const boxes: Box[] = [];
  // Parent links for combinator matching (a symbol: a structuredClone of the tree drops them, so set them here).
  const collect = (box: Box) => { if (box) { boxes.push(box); for (const child of [...box.children, ...(box.inline ?? [])]) child[PARENT] = box; box.children.forEach(collect); (box.inline ?? []).forEach(collectInline); } };
  // The elements inside text (a text leaf's inline content, and theirs): not layout boxes, but elements all the same,
  // with attributes the cascade reads (a style attribute, a dynamic attribute a selector tests). Every check that reads
  // an element's own attributes walks elements, not only boxes.
  const inlineElements: Box[] = [];
  const collectInline = (box: Box) => { inlineElements.push(box); for (const child of [...(box.children ?? []), ...(box.inline ?? [])]) { child[PARENT] = box; collectInline(child); } };
  collect(root);
  const elements = [...boxes, ...inlineElements];
  // Contracts of generated boxes (selector::before / ::after) are applied when the pseudo-element is generated.
  // Each contract as the ua's engine lays its text out (Firefox: its own text widths).
  const contractEngine = resolveUAProfile(options.ua)?.engine;
  const engineContracts = Object.entries(options.boxes ?? {}).map(([selector, contract]) => [selector, contractForEngine(contract, contractEngine)]);
  // Wrapping text takes the plain contract only where it is known to be one text item in Chromium: a box whose text is
  // a single text node, its only child, in markup veriss parsed as written (oneTextNode). Anything else (inline
  // elements, comments, several text nodes, an adapter's expansion, a cell's text runs, a tree given as input) may be
  // split into items, and Chromium may then fit its lines without the kerning across an item edge (breakLines edges):
  // it takes the contract measured for edges (edgeContract; each item also snaps on its own, so a line fits only from its
  // bound plus a unit per character after its first). Text without one (its edge measurement gives the same counts)
  // breaks the same either way (the resolver marks it: textMetrics.edges 'same'); a contract measured before kerning was
  // (no kerning) is not used.
  const forElementEdges = (box: Box, contract: any) => {
    if (contract?.textMetrics?.kind !== 'lines' || (box.oneTextNode && !(box.inline ?? []).length)) return contract;
    if (contract.edgeContract) return contract.edgeContract;
    if (contract.textMetrics.edges === 'same') return contract;
    if (contract.textMetrics.kerning === false) return contract;
    unknown('U_LAYOUT_TEXT_METRICS', `${box.label}: its wrapping text is not known to be one text item (inline elements, comments or an expansion may split it), whose edges may change where Chromium breaks a line next to kerned characters, and its contract has no measurement for them (resolve it again with this version)`, undefined, box);
    return undefined;
  };
  const pseudoContracts = engineContracts.flatMap(([selector, contract]) => { const m = /^(.*)::(before|after)$/.exec(selector as any); return m ? [{ base: m[1], kind: m[2], selector, contract }] : []; });
  for (const [selector, contract] of engineContracts.filter(([selector]) => !/::(?:before|after)$/.test(selector as any))) {
    const selected = boxes.filter(box => matches(selector, box));
    if (!selected.length) throw new Error(`Layout contract does not match a box: ${selector}`);
    for (const box of selected) {
      if (box.contract) throw new Error(`Ambiguous layout contracts for ${box.label}`);
      box.contract = forElementEdges(box, contract!); box.contractSelector = selector as any;
    }
  }
  for (const [path, contract] of Object.entries(options.boxesByPath ?? {})) {
    const box = boxes.find(b => b.path === path);
    if (!box) throw new Error(`Layout contract does not match a box: ${path}`);
    if (box.contract) throw new Error(`Ambiguous layout contracts for ${box.label}`);
    box.contract = forElementEdges(box, contractForEngine(contract as Box['contract'], contractEngine)); box.contractSelector = path;
  }
  // A container sized by a text's contract takes it only where the text has the font and the wrapping it was measured
  // with: elsewhere the text is Unknown, and so is what its width decides.
  const applies = (box: Box, style: Styles, region: Region) => {
    const { font, wrapping } = box.contract ?? {};
    const other = wrapping && wrappingMismatch(style, wrapping), reason = other ?? (font && textFontMismatch(style, font, options.defaultFontSize, box.tag));
    if (reason) throw Object.assign(new Error(other ? `${box.label}: ${reason}` : reason), { code: other ? 'U_LAYOUT_TEXT_METRICS' : 'U_LAYOUT_TEXT_FONT', box, region });
  };
  // A cell's textRuns contracts size its anonymous text blocks, in DOM order.
  for (const box of boxes.filter(box => box.anonymousRuns)) {
    const runs = box.contract?.textRuns ?? [], anonymous = box.children.filter(child => child.anonymous);
    if (runs.length !== anonymous.length) unknown('U_LAYOUT_INTRINSIC', `${box.label} has ${anonymous.length} anonymous text block(s); give its contract one textRuns entry per text run`, undefined, box);
    anonymous.forEach((child, k) => { if (runs[k]) { child.contract = forElementEdges(child, runs[k]); child.contractSelector = `${box.contractSelector} text ${k}`; } });
  }
  // Shadow trees (#48): where the page has any, the document's sheets select in the document's tree scope, and each
  // shadow root's sheet in its own.
  const documentScope = root.treeScopes ? { treeScope: 0 } : {};
  const styleSources = [...(options.reset ?? []).map((sheet: { css: string; file: string }, index: number) => ({ ...sheet, kind: 'reset', file: sheet.file ?? `<reset:${index}>`, ...documentScope })), { css: options.css, kind: 'app', file: options.cssFile ?? '<css>', ...documentScope },...inlineSheets,...(root.shadowSheets ?? []).map((sheet: { css: string; treeScope: number; file: string }) => ({ ...sheet, kind: 'app' }))];
  const { rules, layers, notes = [], keyframes: keyframeNames = new Set(), dependentDeclarations = [], markerSizing = [], firstPseudo = [], radiusRules = [], contentRules = [], userSelectNone = [], keyframeFrames, fontFaces, registered = new Map(), defaultNamespace = [], startingRules = [], unreadContainers = [], authoredRules = [] } = parseSheets(styleSources, (code: string, message: string, line: number | undefined, file: string, detail: any) => {
    if(detail) diagnostics.push({code,message,...detail});
    else unknown(code,message,line,undefined,file);
  }, { shorthandConflicts: options.shorthandConflicts });
  // The constraints the author wrote on each element (data-veriss, @veriss): box.authored (../authored.ts).
  // A rule that does not parse, or two sources that disagree, is an error; a rule that selects nothing in this tree is
  // a warning (an adapter keeps it only where no state has an element it selects).
  {
    const read = authoredRules.filter((rule: Rule) => !rule.problem), report = !relayout;
    authoredHosts = [];
    if (report) for (const rule of authoredRules.filter((rule: Rule) => rule.problem)) diagnostics.push({ code: 'E_CONTRACT_SYNTAX', severity: 'error', box: '@veriss', message: rule.problem, css: [{ property: '@veriss', file: rule.file, line: rule.line }] });
    const used = new Set();
    for (const box of elements) {
      if (box.pseudo) continue;
      const selecting = read.filter((rule: Rule) => rule.selectors.some((sel: Selector) => matches(sel, box)));
      selecting.forEach((rule: Rule) => used.add(rule));
      const { contract, problems } = authoredContract(box.attributes, selecting);
      if (Object.keys(contract).length) box.authored = contract;
      // host: how the page places the component root; on any other element it says nothing, so it is an error.
      if (contract.host) {
        const parent = box[PARENT];
        if (!parent || parent.tag === 'body') authoredHosts.push({ path: box.path, box: box.label, host: contract.host });
        else if (report) diagnostics.push({ code: 'E_CONTRACT_SYNTAX', severity: 'error', box: box.label, path: box.path, source: box.source, message: `${box.label}: host says how the page places the component root, and ${box.label} is not a root (its parent is ${parent.label})` });
      }
      // lines above 1 (a text that may take that many lines) is not modeled yet: its box is Unknown, not checked as one line.
      if (contract.lines > 1 && box.contract?.textMetrics?.linesBound?.lines !== contract.lines) unknown('U_LAYOUT_TEXT_LINES', `${box.label}: lines: ${contract.lines} is modeled for dynamic text with a max-length that wraps anywhere (overflow-wrap: anywhere, greedy lines: no text-wrap: balance or pretty, no hyphens: auto), measured with its font file`, undefined, box);
      if (report) for (const p of problems) diagnostics.push({ code: p.code, severity: 'error', box: box.label, path: box.path, source: box.source, message: `${box.label}: ${p.message}` });
    }
    if (report) for (const rule of read.filter((rule: Rule) => !used.has(rule))) layoutWarnings.push({ code: 'W_CONTRACT_UNMATCHED', severity: 'warning', box: `@veriss ${rule.source}`, selector: rule.source, message: `@veriss ${rule.source} selects no element, so its constraints check nothing`, css: [{ property: '@veriss', file: rule.file, line: rule.line, selector: rule.source }] });
  }
  // A selector testing the value of an attribute that is dynamic on an element (an adapter's placeholder): whether
  // the rule applies there is not known.
  // Likewise a structural pseudo-class on the root of a component: its siblings in the page are not known.
  for (const box of elements) {
    const outsideSiblings = !box[PARENT] && !box.documentRoot;
    if (!outsideSiblings && !Object.values(box.attributes ?? {}).some(isDynamicAttributeValue)) continue;
    for (const rule of rules) for (const selector of rule.selectors ?? []) {
      const tests = dynamicAttributeTests(selector, box);
      const attributes = tests.filter(t => t.kind === 'attribute'), structural = tests.filter(t => ['structural', 'has'].includes(t.kind));
      if (attributes.length && !diagnostics.some((d: any) => d.code === 'U_LAYOUT_ATTRIBUTE' && d.path === box.path)) unknown('U_LAYOUT_ATTRIBUTE', `${box.label}: ${selector.source} tests the value of ${attributes.map(t => t.name).join(', ')}, which is dynamic here`, rule.line, box, rule.file);
      if (structural.length && !diagnostics.some((d: any) => d.code === 'U_LAYOUT_STRUCTURAL' && d.path === box.path)) unknown('U_LAYOUT_STRUCTURAL', `${box.label}: ${selector.source} tests its position among its siblings, which are outside the analyzed root`, rule.line, box, rule.file);
    }
  }
  // A media-query gap: max-width: M and min-width: m with M < m ≤ M + 1 (767px and 768px) leave the widths strictly
  // between them matched by neither (Media Queries 4 treats width as continuous and warns of exactly this; its range
  // syntax, width < 768px, has no gap). A zoomed page or a fractional device pixel ratio can make the CSS viewport
  // width fractional. Not measured: Chromium, Firefox and WebKit round an iframe's viewport width to whole pixels, and
  // browser zoom could not be driven here. Gaps of 0.02px or less (Bootstrap's 767.98px) are the common workaround and
  // are not reported. Reported where the two rules set the same property on the same selector.
  {
    const widthAtoms = (rule: Rule): MediaFeature[] => rule.contexts.filter(c => c.kind === 'media').flatMap(c => c.groups?.length === 1 ? c.groups[0].filter((a: MediaFeature) => a.feature === 'width' && !a.unit) : []);
    const set = (rule: Rule): Set<string> => new Set(rule.selectors.flatMap(sel => rule.declarations.map(d => `${sel.source}|${d.property}`)));
    const below = rules.flatMap((rule: Rule) => widthAtoms(rule).filter(a => a.relation === '<=').map(a => ({ rule, value: a.value })));
    const above = rules.flatMap((rule: Rule) => widthAtoms(rule).filter(a => a.relation === '>=').map(a => ({ rule, value: a.value })));
    for (const b of below) for (const a of above) {
      if (!(cmp(sub(a.value, b.value), div(q(1), q(50))) > 0 && cmp(sub(a.value, b.value), q(1)) <= 0)) continue;
      const shared = [...set(b.rule)].filter(key => set(a.rule).has(key));
      if (!shared.length || layoutWarnings.some(w => w.code === 'W_CSS_MEDIA_GAP' && w.max === number(b.value) && w.min === number(a.value))) continue;
      const [selector, property] = shared[0].split('|');
      layoutWarnings.push({ code: 'W_CSS_MEDIA_GAP', severity: 'warning', max: number(b.value), min: number(a.value), selector, property,
        message: `@media (max-width: ${number(b.value)}px) and @media (min-width: ${number(a.value)}px) leave the widths between them matched by neither (a zoomed page or a fractional device pixel ratio can make the viewport ${(number(b.value) + number(a.value)) / 2}px wide): there ${selector} gets neither rule's ${property}. Use max-width: ${number(a.value) - 0.02}px, or a range query (width < ${number(a.value)}px)` });
    }
  }
  // F5: a media query no viewport matches (every query of its list contradicts itself: min-width above max-width).
  {
    const seen = new Set();
    for (const rule of rules) for (const c of rule.contexts ?? []) {
      if (c.kind !== 'media' || !c.groups?.length || c.groups.length !== c.listed || seen.has(c.params)) continue;
      const never = (group: { feature: string; relation: string; value: Rational; orientation?: string; unit?: string }[]) => ['width', 'height'].some(feature => {
        let lo = null, loStrict = false, hi = null, hiStrict = false;
        const atoms = group.filter((a: { feature: string; relation: string; value: Rational; orientation?: string; unit?: string }) => a.feature === feature);
        // Bounds in different units (px and em) are compared only once resolved: not here.
        if (new Set(atoms.map((a: { feature: string; relation: string; value: Rational; unit?: string }) => a.unit ?? 'px')).size > 1) return false;
        for (const a of atoms) {
          if (['>=', '>', '='].includes(a.relation) && (lo === null || cmp(a.value, lo) > 0 || (cmp(a.value, lo) === 0 && a.relation === '>'))) { lo = a.value; loStrict = a.relation === '>'; }
          if (['<=', '<', '='].includes(a.relation) && (hi === null || cmp(a.value, hi) < 0 || (cmp(a.value, hi) === 0 && a.relation === '<'))) { hi = a.value; hiStrict = a.relation === '<'; }
        }
        return lo !== null && hi !== null && (cmp(lo, hi) > 0 || (cmp(lo, hi) === 0 && (loStrict || hiStrict)));
      });
      if (!c.groups.every(never)) continue;
      seen.add(c.params);
      layoutWarnings.push({ code: 'W_CSS_MEDIA_NEVER', severity: 'warning', media: c.params, selector: rule.selectors?.[0]?.source, css: [{ property: '@media', file: rule.file, line: rule.line, selector: `@media ${c.params}` }],
        message: `@media ${c.params} matches no viewport (its lower bound is above its upper bound): its rules never apply. Check the order of min and max (min-width: 600px and max-width: 900px)` });
    }
  }
  // :disabled / :enabled where an element's disabled attribute is dynamic (an adapter's expression): whether the rule
  // applies is not known.
  if (rules.some((rule: Rule) => rule.selectors.some((sel: Selector) => JSON.stringify(sel).includes('"kind":"disabled"'))) && elements.some(box => box.disabled === 'dynamic')) unknown('U_LAYOUT_ATTRIBUTE', `${elements.find(box => box.disabled === 'dynamic')!.label}: a :disabled or :enabled rule depends on a disabled state that is dynamic, or that browsers decide differently (an option in a disabled select)`);
  // F64: DOM properties written as HTML attributes.
  for (const b of elements) if (b.notAttributes?.length) {
    const how: Record<string, any> = { indeterminate: 'set input.indeterminate = true in script', value: b.tag === 'textarea' ? 'put the text inside <textarea>…</textarea>' : 'put selected on the <option>', defaultvalue: 'write value="…"', defaultchecked: 'write checked', disabled: b.tag === 'a' ? 'the link stays focusable and clickable: remove href and set aria-disabled="true", or use a <button disabled>' : 'the element stays focusable and clickable: use a <button disabled> or aria-disabled="true"', checked: 'only a checkbox or a radio button is checked', readonly: `a ${b.tag === 'select' ? 'select' : 'checkbox or radio'} still changes when clicked: use disabled (or prevent the change in script)`, placeholder: `a ${b.tag === 'input' ? `type=${(b.inputType ?? 'text')} input` : `<${b.tag}>`} shows no placeholder: use a label, or a first <option> for a select`, maxlength: 'it limits text fields only: use max (and min) on a number input', selected: 'only an <option> is selected' };
    layoutWarnings.push({ code: 'W_HTML_ATTRIBUTE_NOT_HTML', severity: 'warning', box: b.label, path: b.path, attributes: b.notAttributes,
      message: `${b.label}: ${b.notAttributes.map((a: string) => a === 'defaultvalue' ? 'defaultValue' : a === 'defaultchecked' ? 'defaultChecked' : a).join(', ')} on <${b.tag}> does nothing${b.notAttributes.every((a: string) => ['disabled', 'checked', 'selected', 'readonly', 'placeholder', 'maxlength'].includes(a)) ? ' (this element does not take it)' : ': it is a DOM property (or a framework prop), not an HTML attribute here'}. ${b.notAttributes.map((a: string) => how[a]).join('; ')}` });
  }
  // F28: presentational attributes on elements they do not map to.
  for (const b of elements) if (b.inertAttributes?.length) layoutWarnings.push({ code: 'W_HTML_ATTRIBUTE_INERT', severity: 'warning', box: b.label, path: b.path, attributes: b.inertAttributes,
    message: `${b.label}: the ${b.inertAttributes.join(', ')} attribute${b.inertAttributes.length > 1 ? 's do' : ' does'} nothing on <${b.tag}> (only some elements — images, tables and their cells, embedded content — take ${b.inertAttributes.length > 1 ? 'them' : 'it'}). Use CSS (${b.inertAttributes.map((a: string) => a === 'bgcolor' ? 'background-color' : a === 'border' ? 'border' : a).join(', ')})` });
  // F27: the HTML parser changed the structure written in the source (the analysis, like the browser, lays out the
  // parsed tree; the CSS was likely written for the source's).
  for (const b of elements) if (b.restructured && !layoutWarnings.some(w => w.code === 'W_HTML_RESTRUCTURED' && w.path === b.path))
    layoutWarnings.push({ code: 'W_HTML_RESTRUCTURED', severity: 'warning', box: b.label, path: b.path, tag: b.tag, rule: 'html-structure', ...restructuredDetail(b), ...(b.restructured === 'dropped' && ['body', 'html'].includes(b.tag) ? { atRoot: true } : {}) });
  // Checklist J3-J6: summary, legend and label placement, and what only the content model forbids.
  for (const w of structureWarnings(boxes, (b: Box) => b[PARENT])) (w.severity === 'error' ? diagnostics : layoutWarnings).push(w);
  // F26: a child combinator through an element the HTML parser inserted (the tbody of a table written with its rows
  // directly inside): table > tr never matches — the selector matches only with the implied element skipped. The
  // subject may be the row (table > tr) or anything below it (table > tr > td, table > tr .x): every box with an implied
  // ancestor is matched against its ancestor chain as written in the source (the implied boxes left out).
  {
    const written = new Map();
    const asWritten = (box: Box) => {
      if (!box || !box[PARENT]) return box;
      if (!written.has(box)) { let parent = box[PARENT]; while (parent?.implied) parent = parent[PARENT]; written.set(box, { ...box, [PARENT]: asWritten(parent) }); }
      return written.get(box);
    };
    const impliedAbove = (box: Box) => { for (let a = box[PARENT], child = box; a; child = a, a = a[PARENT]) if (a.implied) return { implied: a, child }; };
    for (const c of boxes) {
      const above = impliedAbove(c);
      if (!above) continue;
      for (const rule of rules) for (const sel of rule.selectors ?? []) {
        if (sel.state || sel.pseudoElement || layoutWarnings.some(w => w.code === 'W_CSS_SELECTOR_IMPLIED_PARENT' && w.selector === sel.source) || matches(sel, c) || !matches(sel, asWritten(c))) continue;
        const { implied: b, child: row } = above, table = b[PARENT]?.tag ?? 'table';
        layoutWarnings.push({ code: 'W_CSS_SELECTOR_IMPLIED_PARENT', severity: 'warning', box: c.label, path: c.path, selector: sel.source, css: [{ property: 'selector', file: rule.file, line: rule.line, selector: sel.source }],
          message: `${sel.source} never matches ${c.label}: the HTML parser puts a ${b.tag} between ${row === c ? 'it' : `its ${row.tag}`} and the ${table} (no ${b.tag} is written in the source, but every table has one), so a child combinator from the ${table} to the ${row.tag} skips nothing. Write ${table} > ${b.tag} > ${row.tag}, or use a descendant combinator` });
      }
    }
  }
  setRegisteredProperties(registered);
  if (defaultNamespace.length && boxes.some(box => ['svg', 'math'].includes(box.tag))) unknown('U_LAYOUT_CSS', 'A default XHTML @namespace keeps type and universal selectors off the SVG and MathML elements of this page, which is not modeled', defaultNamespace[0].line, undefined, defaultNamespace[0].file);
  layoutWarnings.push(...syntaxWarnings(notes, ['W_CSS_MARKER_IGNORED']));
  // A ::marker rule that sizes the marker (font, line-height, content, …) on a list item: the marker box is not modeled
  // and it changes the first line's height (measured, by amounts browsers differ on).
  {
    const sized = markerSizing.find((note: CssNote) => boxes.some(box => !box.pseudo && note.selectors.some((sel: Selector) => matches(sel, box, new Set(['::marker'])))));
    if (sized) unknown('U_LAYOUT_CSS', `::marker sets ${sized.property}, which sizes the list marker and can change the line's height: the marker box is not modeled`, sized.line, undefined, sized.file);
  }
  // F62: a country code where a language code belongs (:lang(jp) for Japanese, which is ja): it matches no page.
  { const country: Record<string, any> = { jp: 'ja (Japanese)', cn: 'zh (Chinese)', cz: 'cs (Czech)', gr: 'el (Greek)', dk: 'da (Danish)', ua: 'uk (Ukrainian)' };
    const seen = new Set();
    for (const rule of rules) for (const sel of rule.selectors ?? []) for (const part of (sel.parts ?? []).filter((p: any) => p.kind === 'lang')) {
      const code = part.value.split('-')[0];
      if (!country[code] || seen.has(sel.source)) continue; seen.add(sel.source);
      layoutWarnings.push({ code: 'W_CSS_LANG_CODE', severity: 'warning', selector: sel.source, css: [{ property: ':lang', file: rule.file, line: rule.line, selector: sel.source }],
        message: `${sel.source}: ${code} is a country code, not a language code, so :lang(${part.value}) matches lang="${code}" only — the language is ${country[code]}. Write :lang(${country[code].split(' ')[0]})` });
    } }
  layoutWarnings.push(...syntaxWarnings(notes, syntaxNoteOrder.filter(code => code !== 'W_CSS_MARKER_IGNORED')));
  if (rules.some((rule: Rule) => rule.stateLayout && !rule.hoverLayout && !rule.activeLayout) && !options.accessibility) unknown('U_LAYOUT_SELECTOR', 'A :focus rule changes the layout; the focused layout is modeled for the accessibility checks only');
  if (rules.some((rule: Rule) => rule.stateGeometry) && !options.accessibility && !options.integrity) unknown('U_LAYOUT_SELECTOR', 'A state rule moves a box (focus insets or a transform); that is modeled for the accessibility and integrity checks only');
  // style attributes: each element's declarations as a rule that matches only it, element-attached in the cascade.
  const attributeNotes = [];
  for (const box of elements.filter(box => box.inlineStyle !== undefined)) {
    if (box.inlineStyle === 'dynamic') { unknown('U_LAYOUT_CSS', `${box.label}: a dynamic style attribute decides its styles`, undefined, box); continue; }
    // Parsed as the browser parses it, a list of declarations (style-attribute.ts): what it drops is dropped and
    // reported, and the rest is one rule whatever braces the attribute holds.
    const file = `${box.label} style attribute`, selector = `${box.label} [style]`;
    const list = styleDeclarations(box.inlineStyle!);
    if (list.unknown) { unknown('U_LAYOUT_CSS', `${box.label}: the style attribute is not modeled: ${list.unknown}`, undefined, box, file); continue; }
    for (const piece of list.dropped) attributeNotes.push({ code: 'W_CSS_STYLE_ATTRIBUTE_DROPPED', selector, text: piece.text, reason: piece.reason, file, line: 1 });
    const parsed = parseLayoutCSS([{ css: `*{${list.css}}`, file }], (code: string, message: string, line: number, file: string, detail: any) => { if (detail) diagnostics.push({ code, message, ...detail }); else unknown(code, message, line, box, file); }, { shorthandConflicts: options.shorthandConflicts });
    // The notes about one declaration, named after the attribute (the rule is `*` only as a vehicle); those that need
    // the whole sheet (a missing @keyframes, a universal box-sizing) are not taken from the attribute alone.
    attributeNotes.push(...(parsed.notes ?? []).filter((note: CssNote) => styleAttributeNoteCodes.includes(note.code)).map((note: CssNote) => ({ ...note, selector })));
    for (const rule of parsed.rules) { rule.selectors = [{ source: selector, parts: [{ kind: 'path', value: box.path }], specificity: [0, 0, 0] }]; rule.attached = true; rules.push(rule); }
  }
  layoutWarnings.push(...syntaxWarnings(attributeNotes, ['W_CSS_STYLE_ATTRIBUTE_DROPPED', ...styleAttributeNoteCodes]));
  // An animation frame re-layout: the keyframe's layout declarations apply to that one box (animations override the
  // author's normal declarations, like an element-attached rule).
  if (options.$animationFrame) {
    const frame = parseLayoutCSS([{ css: `*{${options.$animationFrame.css}}`, file: 'keyframe' }], (code: string, message: string) => unknown(code, message)).rules;
    for (const rule of frame) { rule.selectors = [{ source: `${options.$animationFrame.path} [keyframe]`, parts: [{ kind: 'path', value: options.$animationFrame.path }], specificity: [0, 0, 0] }]; rule.attached = true; rules.push(rule); }
  }
  for (const rule of rules) { const name = rule.layer === null ? undefined : layers[rule.layer]; if (!('layerName' in rule) || rule.layerName !== name) rule.layerName = name; }
  const bounded = (values: any) => { spend(values.length, 'layout states'); if (values.length > 512) throw new Error('Layout state limit exceeded'); return values; };
  // The regions an out-of-flow child leaves behind, each once: its scrollbar frames (or any other variant of its own
  // layout) come back as endings of the same region, and the parent's layout continues per ending, so a duplicate
  // would lay out every later sibling and ancestor again (once per frame of every absolute scroller on the way up).
  const regionKey = (r: Region) => `${r.vertices.map(v => `${exact(v.x)},${exact(v.y)}`).join(' ')}|${r.constraints.map(c => `${exact(c.slack.x)},${exact(c.slack.y)},${exact(c.slack.b)},${c.strict ? 1 : 0}`).join(' ')}`;
  const distinctRegions = (regions: any[]) => { const seen = new Set(); return regions.filter(r => { const k = regionKey(r); if (seen.has(k)) return false; seen.add(k); return true; }); };

  // Table cells do not overflow their height: the row grows with the content (not modeled), so it is Unknown there.
  function cellGrows(available: Expression, required: Expression, box: Box, region: Region) {
    const failed = clip(region, diff(required, available), true);
    if (failed) diagnostics.push({ code: 'U_LAYOUT_TABLE', severity: 'unknown', message: `${box.label}: the content is taller than the cell here; a table row grows with its content`, box: box.label, path: box.path, source: box.source, axis: 'block', ...ranges(failed) });
  }
  // A scroll container (overflow auto or scroll on an axis) lets its content be scrolled to on that axis: tracks or
  // items going past its content box there are reachable, so they are not reported (hidden or clip, which cut the
  // content off, still are). The CSS value states that intent by default (scrollIntent: 'css', ADR-0021); an explicit
  // overflow / overflowBlock contract on the box takes precedence (a 'fit' contract keeps the obligation), and
  // scrollIntent: 'contract' takes only a contract as the intent.
  const scrolls = (style: Styles, axis: string) => options.scrollIntent !== 'contract' && ['auto', 'scroll'].includes(String(style[`overflow-${axis}`]));
  // Whether the box's content must fit on the axis: its contract's policy where stated, else not where its CSS scrolls.
  const mustFit = (box: Box, style: Styles, axis: string) => {
    const policy = box.contract?.[axis === 'x' ? 'overflow' : 'overflowBlock'];
    return policy !== undefined ? policy === 'fit' : !scrolls(style, axis);
  };
  function obligation(available: Expression, required: Expression, box: Box, region: Region, code: string, axis: string, enabled = true, explain?: any, annotate?: any) {
    checks.push({ box: box.label, path: box.path, code, axis, ...ranges(region), available: affine(available), required: affine(required), enforced: enabled });
    if (!enabled) {
      // A contract allowed this overflow; the integrity rules still report where it happens.
      const failed = clip(region, diff(required, available), true);
      if (failed) waived.push({ box, path: box.path, code, axis, region: failed, self: code !== 'E_LAYOUT_ITEM_SIZE' });
      return;
    }
    const failed = clip(region, diff(required, available), true);
    if (!failed) return;
    // Browsers lay out in fixed units (Firefox 1/60px, Chromium and WebKit 1/64px) and may round once per ancestor and
    // sibling, where this model is exact: a shortfall that stays within LAYOUT_ROUNDING over the whole region is one some
    // browser does not draw (Firefox: 0.022px under a 2fr/1fr grid and a 2/1 flex row, safe-subset fuzz). Unknown.
    if (!clip(failed, diff(required, sum(available, LAYOUT_ROUNDING)), true)) {
      const p = sample(failed);
      diagnostics.push({ code: 'U_LAYOUT_ROUNDING', severity: 'unknown', box: box.label, path: box.path, source: box.source, axis,
        message: `${box.label} is short of what it requires by ${exact(sub(evaluate(required, p), evaluate(available, p)))}px on the ${axis} axis at viewport ${exact(p.x)}px, within the browsers' layout rounding (up to 1/16px): whether a browser draws the overflow depends on its rounding`,
        ...ranges(failed) });
      return;
    }
    const p = sample(failed), need = evaluate(required, p), offered = evaluate(available, p);
    findings.push({ code, severity: 'error', box: box.label, path: box.path, source: box.source, axis,
      message: code === 'E_LAYOUT_ABSOLUTE_CLIPPED' ? `${box.label} reaches past its containing block ${box[PARENT]?.label ?? ''}, which hides its overflow: it needs ${exact(need)}px but only ${exact(offered)}px is visible on the ${axis} axis at viewport ${exact(p.x)}px${block ? ` × ${exact(p.y)}px` : ''}, so the rest is cut off`
        : `${box.label} requires ${exact(need)}px but receives ${exact(offered)}px on ${axis} axis at viewport ${exact(p.x)}px${block ? ` × ${exact(p.y)}px` : ''}`,
      ...ranges(failed), signature: JSON.stringify([box.path, code, axis, affine(available), affine(required)]),
      witness: { viewport: number(p.x), viewportExact: exact(p.x), ...(block ? { viewportHeight: number(p.y), viewportHeightExact: exact(p.y) } : {}), available: number(offered), required: number(need) },
      ...(explain ? { explanation: explain() } : {}),
      ...(annotate ? annotate(offered) : {}),
    });
  }

  // The block-axis fit of a container's content (E_LAYOUT_TRACKS). On a page-flow box (pageFlow: html, body) content
  // past its box is the page scroll: waived, its bottom recorded for the root's check against the viewport. (Only a box
  // of definite height can be passed: an auto one is passed { box } and keeps its check.)
  function pageFlowObligation(own: any, contentOrigin: any, available: Expression, required: Expression, region: Region, enabled: boolean, explain: any, annotate?: any) {
    const flows = Boolean(own?.pageFlow) && enabled;
    obligation(available, required, own.box, region, 'E_LAYOUT_TRACKS', 'block', enabled && !flows, explain, annotate);
    if (!flows) return;
    checks.at(-1).pageScroll = true;
    pageExtents.push({ region, extent: contentOrigin ? sum(contentOrigin.block, required) : null });
  }
  // The file an img or source loads: its one srcset candidate, or (under a device pixel ratio) the smallest density at
  // least that ratio, else the densest. An img's src is its 1x candidate. 'dynamic' when not decided (w descriptors,
  // several candidates without a ratio, a dynamic attribute).
  function loadedSource(srcset: string | null | undefined, src?: string) {
    if (srcset === undefined) return src;
    if (srcset === 'dynamic') return 'dynamic';
    const list: any[] = [];
    for (const part of srcset!.split(',').map((p: string) => p.trim()).filter(Boolean)) {
      const m = /^(\S+)(?:\s+(\d+(?:\.\d+)?)x)?$/.exec(part);
      if (!m || list.some(c => c.density === Number(m[2] ?? 1))) return 'dynamic';
      list.push({ url: m[1], density: Number(m[2] ?? 1) });
    }
    if (typeof src === 'string' && src !== 'dynamic' && !list.some(c => c.density === 1)) list.push({ url: src, density: 1 });
    if (list.length === 1) return list[0].url;
    const ratio = options.$devicePixelRatio;
    if (!list.length) return 'dynamic';
    if (ratio === undefined) return { candidates: list.map(c => c.url) };
    const sorted = [...list].sort((a, b) => a.density - b.density);
    return (sorted.find(c => c.density >= ratio) ?? sorted.at(-1)).url;
  }
  function context(condition: RuleContext, ancestors: Ancestor[]) {
    let target;
    if (condition.kind === 'media') target = { inline: width, block: options.viewport.height ? height : null };
    else {
      const needsBlock = condition.groups.flat().some((atom: { feature: string; relation: string; value: Rational; unit?: string }) => !inlineFeature(atom.feature));
      // (Read from the ancestor's style: a list of ancestors made for a measurement has no container facts of its own.)
      target = ancestors.findLast(({ style }) => (!condition.name || String(style['container-name'] ?? 'none').split(/\s+/).includes(condition.name)) &&
        (style['container-type'] === 'size' || (!needsBlock && style['container-type'] === 'inline-size')));
      if (!target) return { groups: [], target: undefined };
      if (!target.inline && readingStyles) { unmeasuredQueries.add(condition); return { groups: takenToMatch.has(condition) ? [[]] : [], target: undefined }; }
      if (!target.inline) throw Object.assign(new Error(`${target.box.label}: a container query (${condition.params}) asks for its size where it is not known yet`), { code: 'U_LAYOUT_QUERY' });
    }
    const groups = condition.groups.map((group: { feature: string; relation: string; value: Rational; orientation?: string; unit?: string }[]) => group.map((atom: { feature: string; relation: string; value: Rational; orientation?: string; unit?: string }) => {
      // Device resolution: a constant under the analysed device pixel ratio (the devicePixelRatios option).
      if (atom.feature === 'resolution') {
        if (options.$devicePixelRatio === undefined) throw Object.assign(new Error('A resolution media query needs the devicePixelRatios option'), { code: 'U_LAYOUT_QUERY' });
        return { slack: scalar(sub(q(String(options.$devicePixelRatio)), atom.value)), relation: atom.relation };
      }
      if (atom.feature === 'orientation') {
        if (!target.block) throw new Error('An orientation query needs the viewport height domain');
        return { slack: atom.orientation === 'portrait' ? diff(target.block, target.inline!) : diff(target.inline!, target.block), relation: atom.relation };
      }
      const size = inlineFeature(atom.feature) ? target.inline : target.block;
      if (!size) throw new Error('Height condition needs a known container/viewport block size');
      // em and rem in a media query: the user's default font size (the defaultFontSize assumption); rem in a container
      // query: the root element's px font size (known once the root is styled).
      let length = atom.value;
      if (atom.unit === 'initial') {
        if (!options.defaultFontSize) throw Object.assign(new Error(`em and rem in a media query are the user's default font size, which needs the defaultFontSize option: ${condition.params}`), { code: 'U_LAYOUT_QUERY' });
        length = mul(atom.value, q(String(options.defaultFontSize)));
      } else if (atom.unit === 'rem') {
        if (!unitContext.rootFontSize) throw Object.assign(new Error(`rem in a container query needs the html root with a px font-size (or the defaultFontSize option): ${condition.params}`), { code: 'U_LAYOUT_QUERY' });
        length = mul(atom.value, unitContext.rootFontSize);
      }
      return { slack: diff(size, scalar(length)), relation: atom.relation };
    }));
    return { groups, target: target.box?.label, path: target.box?.path };
  }
  // Checklist F: CSS mistakes on one box's computed style (called from the styles of the layout pass, and from a style
  // walk where the layout did not run, so they are reported whether or not the layout is decided).
  // F9: a ::before or ::after styled but with no content is never generated.
  // CSS mistakes found on one box's computed style (rules/css-mistakes.ts, ADR-0016 M5).
  const { firstInert, firstPseudoInert, dialogMarginReset, preserve3dInert, inlineAutoMargin, alignBrowserDependent, inlineTextAlignment, decorationNone, inlineOverflow, inlineStateTransforms, pseudoWithoutContent, cssMistakes, aspectInert, tableRowRadius, contentsInert } = createCssMistakes({
    report: { warnings: layoutWarnings, unknown, diagnostics, ranges },
    facts: { rules, firstPseudo, contentRules, radiusRules, keyframeNames, dependentDeclarations, userSelectNone, transitionSizes, styles, unreadContainers },
    tools: { containsFixed, visuallyHidden: visuallyHiddenStyle, matches, PARENT, droppedOf, droppedPairs, droppedValue, transitionsOf, animationsOf, dependentProperty, ignoringSiblings, directionality, langMatches, asEditable, readWriteKnown, optionalDivergent, optionalDivergence, requiredCapable, asFormField, placeholderField, focusable: (box: Box) => focusableBox(box) },
  });
  const inertDeclarations = createInertDeclarations({ report: { warnings: layoutWarnings, ranges }, facts: { rules },
    tools: { matches, compileSelector, dynamicStates, positive: (value: string) => cmp(q(value), zero) > 0 } });
  // True while the style stage's walk reads styles: a declaration that is not modeled does not stop it there.
  // Issue #55: an img whose size depends on its width/height attributes' ratio, with no file size and no
  // trustImageAttributes (the ratio was dropped where the style is computed: $untrustedImageRatio).
  function untrustedImageRatio(box: Box, style: Styles, region: Region) {
    const how = style.$untrustedImageRatio.dynamic ? 'trustImageAttributes: true to take the attributes as the file\'s size (the loaded file is not known here: a dynamic src or a srcset with width descriptors, so the images option cannot name it)' : 'pass the file\'s natural size in the images option, or trustImageAttributes: true to take the attributes as the file\'s size';
    throw Object.assign(new Error(`${box.label}: its size depends on the ratio of its width/height attributes (${style.$untrustedImageRatio.ratio}), which holds only until the file loads, and its file's size is not known; ${how}`), { code: 'U_LAYOUT_IMAGE', box, region });
  }
  // Checklist I20: an img with an auto width takes it from its height through its ratio (the file's natural size, else
  // the width/height attributes as aspect-ratio: auto w / h under trustImageAttributes, #55), on the content box; with an auto height too, a known
  // file gives its natural width. Measured in Chromium, Firefox and WebKit: a 120×30 picture 24px tall is 96px wide
  // (border-box padding 0 4px and border 1px: 98px; content-box padding 2px: 100px; height: 100% of a 24px parent: 96px).
  // Left auto (Unknown where the width is needed): no ratio, a file whose ratio differs from the attributes (the width
  // changes when it loads: 96px reserved, 24px loaded for a square file), an explicit aspect-ratio, a min- or max-height,
  // a percentage height against a parent without a px height, or non-px padding and border.
  // single1x: the file is the img's src alone (no srcset or picture source). A density descriptor scales the natural
  // size (a 120×30 file as the 2x candidate is 60×15 CSS px, measured), and several candidates leave the loaded one open,
  // so the natural width is used only then; the width from a height and the ratio does not depend on the density.
  function imageWidthFromRatio(style: Styles, natural: { width: number; height: number } | undefined, parentStyle: Styles | null | undefined, single1x: boolean) {
    // Only in block flow: a stretched flex or grid item (column flex, justify-items: stretch) fills its area instead
    // (measured: 300px in a 300px column flex container in all three).
    if (!parentStyle || !['block', 'flow-root', 'list-item'].includes(parentStyle.display) || !['static', 'relative'].includes(style.position)) return style;
    const written = /^auto (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(String(style['aspect-ratio']));
    if (!written && style['aspect-ratio'] !== 'auto') return style;
    // Without the file's size, the attributes' ratio is here only under trustImageAttributes (#55: otherwise it was
    // dropped with the style, and the img is Unknown where its width is needed); E_LAYOUT_IMAGE_RATIO reports a known
    // file that differs.
    const file = natural?.width! > 0 && natural?.height! > 0 ? [natural!.width, natural!.height] : null;
    if (written && file && Number(written[1]) * file[1] !== Number(written[2]) * file[0]) return style;
    const ratio = file ? [null, ...file] : written;
    if (!ratio || Number(ratio[1]) <= 0 || Number(ratio[2]) <= 0) return style;
    if (!['auto', '0', '0px'].includes(String(style['min-block-size'])) || style['max-block-size'] !== 'none') return style;
    const pxOf = (value: any) => ['0', '0px'].includes(String(value)) ? 0 : /^\d+(?:\.\d+)?px$/.test(String(value)) ? Number(String(value).slice(0, -2)) : null;
    const sum = (keys: string[]) => keys.reduce((total: number | null | undefined, key: string) => total === null || pxOf(style[key]) === null ? null : total! + pxOf(style[key])!, 0);
    const inlineEdges = sum(['padding-left', 'padding-right', 'border-left', 'border-right']), blockEdges = sum(['padding-top', 'padding-bottom', 'border-top', 'border-bottom']);
    if (inlineEdges === null || blockEdges === null) return style;
    const borderBox = style['box-sizing'] === 'border-box';
    let height = pxOf(style['block-size']);
    const percent = /^(\d+(?:\.\d+)?)%$/.exec(String(style['block-size']));
    if (percent) {
      // The parent's used height, not its declared one: a min- or max-height clamp changes it (24px with min-height
      // 48px makes the img 48px tall, measured), which is not resolved here.
      const parentHeight = pxOf(parentStyle['block-size']);
      if (parentHeight === null || !['auto', '0', '0px'].includes(String(parentStyle['min-block-size'] ?? 'auto')) || (parentStyle['max-block-size'] ?? 'none') !== 'none') return style;
      const parentEdges = ['padding-top', 'padding-bottom', 'border-top', 'border-bottom'].reduce((total: number | null | undefined, key: string) => total === null || pxOf(parentStyle[key]) === null ? null : total! + pxOf(parentStyle[key])!, 0);
      if (parentEdges === null) return style;
      height = Number(percent[1]) / 100 * Math.max(0, parentStyle['box-sizing'] === 'border-box' ? parentHeight - parentEdges : parentHeight);
    }
    let content;
    if (height !== null) content = Math.max(0, borderBox ? height - blockEdges : height) * Number(ratio[1]) / Number(ratio[2]);
    else if (style['block-size'] === 'auto' && natural && single1x && ['auto', '0', '0px'].includes(String(style['min-inline-size'])) && style['max-inline-size'] === 'none') content = natural.width;
    else return style;
    const width = +(borderBox ? content + inlineEdges : content).toFixed(6);
    return { ...style, 'inline-size': `${width}px` };
  }
  // The rules a box can match, in source order. An id or class, then a positive exact attribute test, then a tag
  // supplies a key from the subject compound. Other selectors are tried on every box. Fold attribute keys so both
  // case modes share the index; the matcher still applies the selector's actual case mode.
  const attributeKey = (name: string, value: string) => JSON.stringify([name, value.toLowerCase()]);
  let ruleIndex: any = null;
  const ruleCandidates = (box: Box, bodyBox: Box | null | undefined) => {
    if (ruleIndex?.size !== rules.length) {
      const keyed = new Map(), add = (key: string, i: number) => { let list = keyed.get(key); if (!list) keyed.set(key, list = []); if (list.at(-1) !== i) list.push(i); };
      const attributeNames = new Set();
      rules.forEach((rule: any, i: number) => {
        for (const selector of rule.selectors ?? []) {
          const parts = selector.parts ?? [];
          const id = parts.find((part: SelectorPart) => part.kind === 'id'), cls = parts.find((part: SelectorPart) => part.kind === 'class');
          if (id || cls) {
            add(id ? `#${id.value}` : `.${cls.value}`, i);
            continue;
          }
          const attr = parts.find((part: SelectorPart) => part.kind === 'attribute' && part.operator === '=');
          if (attr) {
            attributeNames.add(attr.name);
            add(attributeKey(attr.name, attr.value), i);
          } else {
            const tag = parts.find((part: SelectorPart) => part.kind === 'tag' && part.value !== '*');
            add(tag ? `<${tag.value}` : '*', i);
          }
        }
      });
      ruleIndex = { size: rules.length, keyed, attributeNames };
    }
    const keys = (element: Box | null | undefined) => {
      if (!element) return [];
      const keys = [`#${element.id}`, ...(element.classes ?? []).map(c => `.${c}`), `<${element.tag}`];
      if (ruleIndex.attributeNames.size && element.attributes) for (const [name, value] of Object.entries(element.attributes)) {
        // Value tests cannot match a dynamic value. The separate selector diagnostics still report it as Unknown.
        if (ruleIndex.attributeNames.has(name) && !isDynamicAttributeValue(value)) keys.push(attributeKey(name, String(value)));
      }
      return keys;
    };
    const found = new Set(ruleIndex.keyed.get('*'));
    for (const key of [...keys(box), ...keys(bodyBox)]) for (const i of ruleIndex.keyed.get(key) ?? []) found.add(i);
    return [...found].sort((a: any, b: any) => a - b).map(i => rules[i! as any]);
  };
  // A cell of a collapsing table takes its share of the shared borders (tableAsGrid sets $collapsed): the cascade's own
  // widths are read with it cleared.
  // computeStyle is a function of the box, which relevant rules are active, the state, the inherited style and the
  // style environment of css.ts (the root font size, which the root's media rules change per region, the UA profile,
  // the registered properties and the safe area); the layout asks again for the same box under many regions and
  // parents (128,050 calls with 182 distinct inputs on a visibility fuzz case). The memo keys the environment by its
  // content and compares the inherited style by what computeStyle reads of it (inheritedRead, sameInherited). A hit replays the custom-property work the first call spent: that work goes to
  // the call being computed (a ledger), also when it is a lookup through an ancestor's environment, whose recorded
  // spend function is the memo's. Hits share variable environments, whose lookups are cached, so the budget can run
  // out later than without the memo, never on a different style. A throwing call is not kept.
  const styleMemo = new WeakMap(), inheritedIds = new WeakMap(), inheritedByContent = new Map(), functionIds = new WeakMap();
  let functionNext = 0;
  const memoValue = (key: string, value: any) => {
    if (value === undefined) return '\u0000undefined';
    if (typeof value === 'bigint') return `\u0000bigint:${value}`;
    if (typeof value === 'function') { if (!functionIds.has(value)) functionIds.set(value, ++functionNext); return `\u0000function:${functionIds.get(value)}`; }
    if (value instanceof Map) return {'\u0000map': [...value]};
    if (value instanceof Set) return {'\u0000set': [...value]};
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return {'\u0000class': value.constructor?.name, ...value};
    return value;
  };
  const inheritedId = (inherited: unknown) => {
    if (inherited === null || typeof inherited !== 'object') return String(inherited);
    let id = inheritedIds.get(inherited);
    if (id === undefined) {
      const content = JSON.stringify(inherited, memoValue);
      id = inheritedByContent.get(content);
      if (id === undefined) inheritedByContent.set(content, id = inheritedByContent.size + 1);
      inheritedIds.set(inherited, id);
    }
    return id;
  };
  // A pseudo-element's box is made afresh by each caller ({...box, pseudo}): copies that are shallowly equal (the same
  // keys, the same primitives, the same objects; any empty array alike) share one entry, as computeStyle cannot tell them apart.
  const objectIds = new WeakMap(), pseudoBoxes = new Map();
  let objectNext = 0;
  const objectId = (value: Map<any, any>) => { let id = objectIds.get(value); if (id === undefined) objectIds.set(value, id = ++objectNext); return id; };
  const memoBox = (box: Box) => {
    if (!box.pseudo) return box;
    const content = Reflect.ownKeys(box).map(key => { const value = box[key as any]; return `${String(key)}=${typeof value}:${Array.isArray(value) && !value.length ? '[]' : value !== null && (typeof value === 'object' || typeof value === 'function') ? objectId(value) : String(value)}`; }).join('\u0001');
    let kept = pseudoBoxes.get(content);
    if (!kept) pseudoBoxes.set(content, kept = box);
    return kept;
  };
  let ledger: any = null;
  const memoSpend = (count: number) => { ledger?.push(count); return spendVariables(count); };
  const environmentKey = () => {
    const {rootFontSize, uaProfile, registeredProperties, safeArea} = styleEnvironment();
    return `${JSON.stringify([rootFontSize, safeArea], memoValue)}|${uaProfile ? objectId(uaProfile) : ''}|${objectId(registeredProperties)}`;
  };
  // Two parents' styles give a box the same style where every key computeStyle reads holds the same value; variable
  // environments are the same where their keys are (variables.ts). Compared value by value, not as JSON text: a
  // parent's style has a few hundred values, and the text of each cost more than most boxes' styles did. (A value that
  // is an object other than an environment is the same only as the same object: unequal ones are computed again.)
  const sameInherited = (a: any, b: any) => {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    let keys = 0;
    for (const key of Object.keys(a)) {
      if (!inheritedRead(key)) continue;
      keys++;
      if (!Object.hasOwn(b, key)) return false;
      const x = a[key], y = b[key];
      if (x === y || (key === '$variables' && typeof x?.key === 'string' && x.key === y?.key)) continue;
      return false;
    }
    for (const key of Object.keys(b)) if (inheritedRead(key)) keys--;
    return keys === 0;
  };
  // (One view per parent's style: its children share it.)
  const views = new WeakMap();
  const viewOf = (inherited: Styles | undefined) => {
    if (inherited === null || typeof inherited !== 'object') return inherited;
    let view = views.get(inherited);
    if (!view) views.set(inherited, view = Object.freeze(inheritedView(inherited)));
    return view;
  };
  function memoStyle(relevant: Rule[], box: Box, active: (rule: Rule) => boolean, inherited: Styles | undefined, state: Set<string> | undefined) {
    const key = `${relevant.map(rule => active(rule) ? 1 : 0).join('')}|${[...(state ?? [])].join(',')}|${environmentKey()}`;
    const owner = memoBox(box);
    let byKey = styleMemo.get(owner);
    if (!byKey) styleMemo.set(owner, byKey = new Map());
    let entries = byKey.get(key);
    if (!entries) byKey.set(key, entries = []);
    // (The same parent object first: most repeated calls pass it again, and comparing values is the slow part.)
    const kept = entries.find((entry: any) => entry.inherited === inherited) ?? entries.find((entry: any) => sameInherited(entry.inherited, inherited));
    if (kept) { for (const count of kept.spent) memoSpend(count); return kept.style; }
    const outer = ledger, spent = ledger = [];
    let style;
    // (Given only what it is compared by, computeStyle cannot read a key the memo does not compare.)
    try { style = computeStyle(relevant, box, active, viewOf(inherited), {spend: memoSpend, state}); }
    finally { ledger = outer; outer?.push(...spent); }
    // One object for every caller that asks for this style: frozen, so a caller that would change it copies it instead
    // (a copy of a style this size costs as much as computing it, #56).
    entries.push({inherited, style: Object.freeze(style), spent});
    return style;
  }
  // A style made from another by a change that reads only that style (the memo's styles are shared): one copy per kind of
  // change, frozen like the style it came from. Copying a style of a few hundred values at every call cost more than
  // computing most of them, and each fresh copy missed the memos keyed by the style object.
  const derivedStyles = new WeakMap();
  const derived = (style: Styles, kind: string, make: any) => {
    let byKind = derivedStyles.get(style);
    if (!byKind) derivedStyles.set(style, byKind = new Map());
    let made = byKind.get(kind);
    if (!made) byKind.set(kind, made = Object.freeze(make(style)));
    return made;
  };
  function styles(box: Box, ...rest: any[]): StyleState[] { const out = cascadeStyles(box, ...(rest as [Region, any[], any, any])); return box.$collapsed ? out.map(s => ({ ...s, style: { ...s.style, ...box.$collapsed } })) : out; }
  // The root's font size, which rem is relative to; null where its region does not resolve it (vw, larger, calc(), …):
  // rem is unknown there, never the size another region of the root resolved to.
  function rootSize(style: Styles): Rational | null {
    const fs = String(style['font-size']);
    if (/^\d+(?:\.\d{1,20})?px$/.test(fs)) return px(fs);
    // defaultFontSize (the user's default font size, an assumption the caller states): the root's medium, %, em
    // or rem font-size resolves against it, so rem lengths do too.
    if (!options.defaultFontSize) return null;
    const base = q(String(options.defaultFontSize)), m = fs.match(/^(\d+(?:\.\d{1,20})?)(%|em|rem)$/);
    return ['medium', 'ua-default', 'initial', 'unset', 'revert'].includes(fs) ? base : m ? mul(base, m[2] === '%' ? div(q(m[1]), q('100')) : q(m[1])) : null;
  }
  // Padding, gap and margin that depend on the viewport, each a px constant or a linear length per region.
  // A margin that varies is not modeled. (The style checks read what is written.)
  function spacingStates(box: Box, style: Styles, region: Region, root: boolean): Piece<Styles>[] {
    const keys = readingStyles || style.$unmodeled?.length || style.$dynamic?.length ? [] : spacingProperties.filter(key => typeof style[key] === 'string' && isViewportSpacing(style[key]));
    let states: Piece<Styles>[] = [{ region, value: style }];
    for (const key of keys) {
      const refuse = (message: string): never => { const source = style.$sources?.[key]; throw Object.assign(new Error(`${box.label}: ${key}: ${style[key]} ${message}`), { code: 'U_LAYOUT_CSS', box, ...(source ? { css: { file: source.file, line: source.line } } : {}) }); };
      const margin = key.startsWith('margin-');
      const pieces = (r: Region): Piece[] => {
        const outer = unitContext.rootFontSize;
        if (root) unitContext.rootFontSize = rootSize(style); // (The root's own is set only once it is laid out.)
        try { return lengthPieces(style[key], null, r, style, margin); } catch (error: any) { return refuse(`is not resolved (${error.message})`); }
        finally { unitContext.rootFontSize = outer; }
      };
            states = states.flatMap(state => pieces(state.region).flatMap((piece): Piece<Styles>[] => {
        const used = margin ? { yes: [piece.region], no: [] } : partition(piece.region, piece.value, '>');
        const constant = constantOf(piece.value) ? decimal(piece.value.b) : null;
        if (constantOf(piece.value) && constant === null) refuse('has no exact px value');
        const text = constant === '0' ? '0' : constant !== null ? `${constant}px` : linearLength(piece.value);
        return [...used.yes.map(r => ({ region: r, value: { ...state.value, [key]: text } })), ...used.no.map(r => ({ region: r, value: { ...state.value, [key]: '0' } }))];
      }));
      if (states.length > 512) throw new Error('Conditional region limit exceeded');
      spend(states.length, 'spacing', box);
      if (margin && states.some(state => !state.value[key].endsWith('px') && state.value[key] !== '0')) refuse('varies with the viewport, which is not modeled for a margin');
    }
    return states;
  }
  function cascadeStyles(box: Box, region: Region, ancestors: Ancestor[], inherited: any, emit: boolean, gridItem = true, state?: Set<string>): StyleState[] {
    // What the input could not model on this box (an element with no size adapter, an attribute that renders here,
    // text mixed with elements): Unknown where the layout reaches it.
    if (box.$unknowns?.length && !readingStyles) { const u = box.$unknowns[0]; throw Object.assign(new Error(u.message), { code: u.code, box }); }
    const candidates = ruleCandidates(box, box.documentRoot ? (box.children ?? []).find(child => child.tag === 'body') : null);
    spend(candidates.length + 1, 'style matching', box.label as any);
    if (preferences.length) state = new Set([...(state ?? []), ...preferences]);
    if (box.pseudo) state = new Set([...(state ?? []), `::${box.pseudo}`]);
    // The focused re-layout: the one focused box (focus-at:<path>) has :focus/:focus-visible, its ancestors :focus-within.
    const focusAt = preferences.find((p: string) => p.startsWith('focus-at:'))?.slice(9);
    if (focusAt !== undefined && !box.pseudo && (box.path === focusAt || focusAt.startsWith(box.path + '/'))) state = new Set([...(state ?? []), 'focus-within', ...(box.path === focusAt ? ['focus', 'focus-visible'] : [])]);
    // The hovered re-layout: the hovered box and its ancestors match :hover.
    if (hovered !== undefined && !box.pseudo && (box.path === hovered || hovered.startsWith(box.path + '/'))) state = new Set([...(state ?? []), 'hover']);
    if (pressed !== undefined && !box.pseudo && (box.path === pressed || pressed.startsWith(box.path + '/'))) state = new Set([...(state ?? []), 'active']);
    // :checked holds for a checkbox/radio with the checked attribute unless the unchecked state is asked for.
    if (box.nativeStates?.checked && !state?.has('unchecked')) state = new Set([...(state ?? []), 'checked']);
    // (For the viewport, body's ::-webkit-scrollbar rules too: Chromium draws the page scrollbar from them; computeStyle.)
    const bodyBox = box.documentRoot ? (box.children ?? []).find(child => child.tag === 'body') : null;
    const relevant = candidates.filter(rule => rule.selectors.some((selector: Selector) => matches(selector, box, state) || (bodyBox && rule.webkitScrollbar && matches(selector, bodyBox, state))));
    const contexts = new Map();
    for (const rule of relevant) for (const condition of rule.contexts) if (!contexts.has(condition)) contexts.set(condition, context(condition, ancestors));
    // An img in a picture: the first earlier source with a srcset whose media matches (and whose type Chromium
    // decodes) is selected; its media conditions split the region like a media rule.
    const pictureSources = (() => {
      const picture = box.tag === 'img' && !box.pseudo ? ancestors.at(-1)?.box : null;
      if (picture?.tag !== 'picture') return [];
      return (picture.children ?? []).slice(0, picture.children.indexOf(box)).filter((child: Box) => child.tag === 'source' && child.imageSize?.srcset !== undefined).map((source: Box) => {
        const facts = source.imageSize!;
        if ([facts.srcset, facts.media, facts.type].includes('dynamic')) throw Object.assign(new Error(`${box.label}: a picture source with a dynamic srcset, media or type is not modeled`), { code: 'U_LAYOUT_IMAGE' });
        // A type not every browser decodes (image/jxl, an unknown one): a browser that does not skips the source. Kept for
        // the layout (Unknown where it is selected) and skipped for the size declaration (where it is skipped, the img's
        // own declaration is what holds: measured, an image/x-bogus source's width/height never apply).
        const undecodable = facts.type !== undefined && !/^image\/(?:avif|webp|png|jpeg|gif|svg\+xml)$/i.test(facts.type.trim());
        let condition = null;
        if (facts.media !== undefined && facts.media.trim() && facts.media.trim().toLowerCase() !== 'all') {
          try { condition = parseCondition(facts.media, 'media'); } catch (error: any) { throw Object.assign(new Error(`${box.label}: source media ${facts.media}: ${error.message}`), { code: 'U_LAYOUT_IMAGE' }); }
          if (condition.groups.flat().some((atom: { feature: string; preference?: string; relation?: string; value?: Rational }) => atom.preference)) throw Object.assign(new Error(`${box.label}: a preference media query on a picture source is not modeled`), { code: 'U_LAYOUT_IMAGE' });
          contexts.set(condition, context(condition, ancestors));
        }
        return { condition, facts, src: loadedSource(facts.srcset), undecodable };
      });
    })();
    let regions = [region];
    const split = new Set();
    for (const compiled of contexts.values()) for (const atom of compiled.groups.flat()) {
      const key = JSON.stringify([affine(atom.slack), atom.relation]);
      if (split.has(key)) continue; split.add(key);
      regions = regions.flatMap(r => { const p = partition(r, atom.slack, atom.relation); return [...p.yes, ...p.no]; });
      if (regions.length > 512) throw new Error('Conditional region limit exceeded');
    }
    return regions.flatMap(r => {
      // (Each condition once per region: the rules that share one ask it again.)
      const p = sample(r), activeOf = new Map();
      const activeContext = (compiled: any) => { let on = activeOf.get(compiled); if (on === undefined) activeOf.set(compiled, on = compiled.groups.some((group: { slack: Expression; relation: string }[]) => group.every((atom: { slack: Expression; relation: string }) => compare(cmp(evaluate(atom.slack, p), zero), atom.relation)))); return on; };
      const active = (rule: Rule) => rule.contexts.every((condition: RuleContext) => activeContext(contexts.get(condition)));
      let cascaded: Styles;
      try {cascaded=memoStyle(relevant,box,active,inherited,state);}
      catch(error: any) {error.box ??= box;throw error;}
      return spacingStates(box, cascaded, r, box.tag === 'html' && !ancestors.length).map(({ region: r, value: resolved }) => {
      let style = resolved;
      // A declaration the analysis does not model applies to this box: what is laid out from this style is Unknown. The
      // style checks (readingStyles: the style stage's walk) still read the rest.
      // A rule that only hides the box in a state not laid out (F49) is waived on an absolutely positioned or fixed box
      // that is rendered in the laid-out state: hiding it moves no other box. A box hidden here and shown in the other
      // state (a clear button shown once the user types) is never laid out shown: kept Unknown.
      if (style.$unmodeled?.length && ['absolute', 'fixed'].includes(style.position) && style.display !== 'none') { const $unmodeled = style.$unmodeled.filter((u: { message: string; code: string; file: string; line: number; outOfFlowHide?: boolean }) => !u.outOfFlowHide); style = {...style, $unmodeled}; if (!$unmodeled.length) delete style.$unmodeled; }
      for (const { name, property } of style.$inheritedReads ?? []) inheritedReads.set(name, Boolean(inheritedReads.get(name)) || !paintsOnly(property));
      if (style.$unmodeled?.length && !readingStyles) { const u = style.$unmodeled[0]; throw Object.assign(new Error(u.message), { code: u.code, css: { file: u.file, line: u.line }, box }); }
      // A dynamic value wins here: what is laid out depends on a value nobody declared (an error, not an Unknown: the
      // author is asked to declare its values).
      if (style.$dynamic?.length && !readingStyles) { const d = style.$dynamic[0]; throw Object.assign(new Error(`${box.label}: ${d.property} is the dynamic value ${d.dynamic.written} (${d.selector}, ${d.file}:${d.line}), which wins the cascade here; declare the values it may take`), { code: 'E_LAYOUT_DYNAMIC_VALUE', dynamic: { ...d.dynamic, property: d.property, file: d.file, line: d.line, selector: d.selector }, box, region: r }); }
      // The inherited values the body and the boxes standing for a child's root or for children have (ADR 0031): what a
      // component's root inherits where its summary was made, and where a parent puts it. {varied} where they differ.
      if (!state && !box.pseudo && !box.anonymous && (box.tag === 'body' || placeholderTags.has(box.tag))) {
        let lang; for (let b = box; b; b = b[PARENT]) if (typeof b.lang === 'string' || typeof b.attributes?.lang === 'string') { lang = b.lang ?? b.attributes!.lang; break; }
        const values = Object.fromEntries([...layoutInherited().filter(p => style[p] !== undefined).map(p => [p, typeof style[p] === 'string' ? style[p] : JSON.stringify(style[p])]), ['lang', lang ?? '']]);
        if (!customContext.has(box.path)) customContext.set(box.path, new Map());
        customContext.get(box.path)!.set(style.$variables.key, style.$variables);
        const seen = inheritedContext.get(box.path);
        inheritedContext.set(box.path, seen && (seen.varied || JSON.stringify(seen.values) !== JSON.stringify(values)) ? { path: box.path, tag: box.tag, varied: true } : { path: box.path, tag: box.tag, values });
      }
      // reportTextFonts: the computed font of each text leaf (for a caller that measures it with a font file and
      // analyses again with a font contract); {varied: true, classes} where it differs across the domain.
      // (A text field's placeholder too: its text and the field's font.)
      if (options.reportTextFonts && !state && box.tag === 'input' && typeof box.attributes?.placeholder === 'string' && box.attributes.placeholder.trim()) {
        const facts = { placeholder: true, classes: box.classes, text: box.attributes.placeholder, family: style['font-family'], size: style['font-size'], lineHeight: style['line-height'], weight: style['font-weight'], style: style['font-style'], whiteSpace: 'nowrap', overflowWrap: 'normal', letterSpacing: style['letter-spacing'], lang: style.$lang };
        const seen = textFonts.get(box.path);
        textFonts.set(box.path, seen && (seen.varied || JSON.stringify(seen) !== JSON.stringify(facts)) ? { varied: true, placeholder: true, classes: box.classes } : facts);
      }
      // A text leaf with inline elements (a span, a link) is not one run of one font: reported as varied, with its
      // classes, so that the caller counts it as a text it did not measure (rather than not as a text at all).
      if (options.reportTextFonts && !state && box.text && !box.pseudo && (box.inline ?? []).length && !box.anonymous) textFonts.set(box.path, { varied: true, inline: true, classes: box.classes });
      if (options.reportTextFonts && !state && box.text && !box.pseudo && !(box.inline ?? []).length && !box.anonymous) {
        const facts = { classes: box.classes, text: box.textContent ?? '', ...(box.authored?.lines === 1 ? { oneLine: true } : {}), ...(box.authored?.maxLength !== undefined ? { maxLength: String(box.authored.maxLength) } : {}), ...(box.authored?.characters !== undefined ? { characters: box.authored.characters } : {}), ...(box.authored?.lines! > 1 ? { lines: box.authored!.lines } : {}), textWrapStyle: style['text-wrap-style'] ?? 'auto', hyphens: style.hyphens ?? 'manual', family: style['font-family'], size: style['font-size'], lineHeight: style['line-height'], weight: style['font-weight'], style: style['font-style'], whiteSpace: style['white-space'], overflowWrap: style['overflow-wrap'], wordBreak: style['word-break'] ?? 'normal', letterSpacing: style['letter-spacing'], lang: style.$lang, textOverflow: style['text-overflow'], overflowX: style['overflow-x'], label: box.label };
        const seen = textFonts.get(box.path);
        // Where it differs across the domain: varied, with its classes (the caller counts it as a text not measured).
        textFonts.set(box.path, seen && (seen.varied || JSON.stringify(seen) !== JSON.stringify(facts)) ? { varied: true, classes: box.classes } : facts);
      }
      // (An inline-level box in block flow, where block flow is laid out as a grid: its contents are laid out as its
      // block-level display's, inline-flex as flex and inline-grid as grid. Where it sits on its line is decided by
      // the block's layout: alone on the line it is admitted (loneInlineLevel), otherwise Unknown.)
      if (gridItem && inherited && ['inline', 'inline-block', 'inline-flex', 'inline-grid'].includes(style.display)) style = derived(style, 'inlineLevel', (style: Styles) => ({ ...style, display: ({ 'inline-flex': 'flex', 'inline-grid': 'grid' } as Record<string, any>)[style.display] ?? 'block', $inlineLevel: true, $inlineDisplay: style.display }));
      // A button (or input type=button/submit/reset) that is not a flex or grid container lays its content out in an
      // anonymous box centred vertically in its content box, at the top where the content overflows (HTML rendering,
      // "button layout"; measured in Chromium, Firefox and WebKit for block, inline-block, flow-root, table and list-item,
      // sized by height, min-height, grid and flex stretch, with padding and borders; e2e/layout-button-centre.spec.mjs).
      // Its own align-content does nothing there (start, end, unsafe center: measured). $buttonCentre marks it.
      if (!box.pseudo && buttonLikeBox(box) && !['flex', 'grid', 'inline-flex', 'inline-grid', 'none', 'contents'].includes(String(style.display))) style = derived(style, 'buttonCentre', (style: Styles) => ({ ...style, 'align-content': 'normal', $buttonCentre: true }));
      // (Its own margins kept for lineBox, which derives the placing margins from them again in every pass.)
      // (A link around the image on that line, lineWrapper, is laid out as a block over the line: its overrides too.)
      if (style.$inlineLevel && lineBoxes.has(box.path)) { const placed = lineBoxes.get(box.path); style = { ...style, ...placed, $own: Object.fromEntries(Object.keys(placed).filter(key => !key.startsWith('$')).map(key => [key, style[key]])) }; }
      // content-visibility: auto: on screen the box lays out as usual; offscreen it is size-contained. Admitted where
      // its width does not come from its content (block flow, or grid columns that are not content-sized: a bare fr is
      // minmax(auto, fr), sized up to the item's min-content), so that only its height changes offscreen
      // (W_LAYOUT_CONTENT_VISIBILITY_SIZE).
      if (style['content-visibility'] === 'auto') {
        const ps = ancestors.at(-1)?.style;
        const contentSized = !ps || !(ps.$blockFlow || ['block', 'list-item'].includes(ps.display) || (ps.display === 'grid' && !contentSizedColumns(String(ps['grid-template-columns'])))) || ['absolute', 'fixed'].includes(style.position) || style.$fixed
          // (An inline-level box is shrink-to-fit: its width is its content's, in block flow too.)
          || Boolean(style.$inlineLevel);
        if (contentSized) throw Object.assign(new Error(`${box.label}: content-visibility: auto size-contains it offscreen, and its width depends on its content here; that is not modeled`), { code: 'U_LAYOUT_CSS', box });
      }
      // A list item lays out as a block: its outside marker takes no part in the layout (measured). An inside marker
      // is an inline box in the first line, which is not modeled.
      // resize lets the user drag the box's size, which the analysis does not know; it applies only to a box whose
      // overflow is not visible (CSS UI 4 §6.1). Elsewhere it does nothing (W_LAYOUT_DECLARATION_INERT).
      if (style.resize && style.resize !== 'none' && ['overflow-x', 'overflow-y'].some(key => !['visible', 'clip'].includes(String(style[key])))) throw Object.assign(new Error(`${box.label} is resize: ${style.resize}: the user can drag its size, which is not modeled`), { code: 'U_LAYOUT_CSS', box });
      if (style.display === 'list-item') {
        if (style['list-style-position'] === 'inside' && style['list-style-type'] !== 'none') throw Object.assign(new Error(`${box.label} has an inside list marker, which takes part in its first line; that is not modeled`), { code: 'U_LAYOUT_CSS', box });
        style = derived(style, 'listItem', (style: Styles) => ({ ...style, display: 'block', $listItem: true }));
      }
      // position: sticky with every inset auto never sticks (a sticky box is offset only by its inset properties):
      // it is laid out like position: relative, and the author probably forgot top: 0.
      if (style.$sticky && !box.pseudo && ['top', 'bottom', 'left', 'right'].every(side => style[side] === undefined || style[side] === 'auto')) {
        style = { ...style, $sticky: false } as any;
        if (emit && !layoutWarnings.some(w => w.code === 'W_LAYOUT_STICKY_NO_INSET' && w.path === box.path)) layoutWarnings.push({ code: 'W_LAYOUT_STICKY_NO_INSET', severity: 'warning', box: box.label, path: box.path,
          message: `${box.label} is position: sticky with no top, bottom, left or right: a sticky box sticks only by its insets, so it scrolls away like position: relative. Add top: 0 (or the edge it should stick to)`, ...ranges(r) });
      }
      // An absolute box with both insets of an axis (inset: 0 overlays): an auto size fills the containing block
      // between them, width = 100% − start − end − its own padding and border under content-box (CSS 2 §10.3.7); with
      // an explicit size it is over-constrained and the end inset is ignored (right in ltr, left in rtl; bottom).
      // An absolute box with both insets of an axis auto sits at its static position. In a grid container that is the
      // container's padding edge (css-grid-1 §9.4); when that container is also the containing block (positioned),
      // it is an inset of 0 on the start side (the visually hidden "sr-only" pattern, a badge without offsets).
      // A fixed body (a scroll lock: position: fixed; left: 0; right: 0) with an auto inset pair sits at its static
      // position: the html's content edge. With no margin or border on html that is the viewport's origin plus html's
      // padding at scroll 0 (measured in Chromium, Firefox and WebKit, grid and block html).
      if (style.$fixed && box.tag === 'body' && !box.pseudo && ancestors.at(-1)?.box?.documentRoot) {
        const html = ancestors.at(-1)!.style, none = (side: string) => style[side] === undefined || style[side] === 'auto';
        const zero = (v: any) => ['0', '0px', undefined].includes(v === undefined ? undefined : String(v)), pxOr0 = (v: any) => /^(?:0|\d+(?:\.\d+)?px)$/.test(String(v ?? '0'));
        const plain = ['top', 'right', 'bottom', 'left'].every(side => zero(html[`margin-${side}`]) && zero(html[`border-${side}`])) && html.direction !== 'rtl' && style.direction !== 'rtl';
        if (plain && none('left') && none('right') && pxOr0(html['padding-left'])) style = { ...style, left: String(html['padding-left'] ?? '0') === '0' ? '0px' : html['padding-left'], $staticPosition: true, $staticInline: true } as any;
        if (plain && none('top') && none('bottom') && pxOr0(html['padding-top'])) style = { ...style, top: String(html['padding-top'] ?? '0') === '0' ? '0px' : html['padding-top'], $staticPosition: true, $staticBlock: true } as any;
      }
      if (style.position === 'absolute' && !style.$fixed && !box.pseudo) {
        const parentStyle = ancestors.at(-1)?.style;
        if (parentStyle && ['grid', 'inline-grid'].includes(parentStyle.display) && parentStyle.position !== 'static') {
          const none = (side: string) => style[side] === undefined || style[side] === 'auto';
          const inlineStart = style.direction === 'rtl' ? 'right' : 'left';
          if (none('left') && none('right')) style = { ...style, [inlineStart]: '0px', $staticPosition: true, $staticInline: true } as any;
          // That edge is where the box sits only when it is not aligned: its align-self, or the grid's align-items, moves
          // the static position (measured: align-items: flex-end on an 80px grid puts a 20px absolute child at 60).
          const aligned = (value: string | null | undefined) => !['auto', 'normal', 'stretch', 'start', 'flex-start', 'self-start'].includes(String(value ?? 'auto'));
          const blockAlign = String(style['align-self'] ?? 'auto') === 'auto' ? parentStyle['align-items'] : style['align-self'];
          // Unknown in the layout; the style-only walk keeps reading the box (with its declared insets).
          if (none('top') && none('bottom') && aligned(blockAlign)) { if (!readingStyles) throw Object.assign(new Error(`${box.label}: an absolute box with auto top and bottom aligned by ${String(style['align-self'] ?? 'auto') === 'auto' ? `its grid's align-items: ${blockAlign}` : `align-self: ${blockAlign}`} has a static position that is not modeled`), { code: 'U_LAYOUT_CSS', box }); }
          else if (none('top') && none('bottom')) style = { ...style, top: '0px', $staticPosition: true, $staticBlock: true } as any;
        }
        // In a block container that is also the containing block, a block-level box with both inline insets auto starts
        // at the container's content edge: its inline-start padding inside the padding box (measured in Chromium,
        // Firefox and WebKit, ltr and rtl, with a margin added as with an inset). A box that was inline-level sits on a
        // line (text-align moves it), and the block axis depends on the boxes before it: both stay Unknown.
        else if (parentStyle && ['block', 'flow-root', 'list-item'].includes(parentStyle.display) && parentStyle.position !== 'static' && !style.$inlineLevel && ['block', 'flow-root', 'flex', 'grid', 'table', 'list-item'].includes(String(style.display ?? 'block'))) {
          const none = (side: string) => style[side] === undefined || style[side] === 'auto';
          const rtl = parentStyle.direction === 'rtl', start = rtl ? 'right' : 'left';
          const padding = String(parentStyle[`padding-${start}`] ?? '0');
          if (none('left') && none('right') && parentStyle.direction === style.direction && /^(?:0|\d+(?:\.\d+)?px)$/.test(padding)) style = { ...style, [start]: padding === '0' ? '0px' : padding, $staticPosition: true, $staticInline: true } as any;
        }
      }
      // (A display: none box generates no geometry and is skipped when collected: it is not held to these rules.)
      if (style.position === 'absolute' && style.display !== 'none') {
        // A replaced element or form control with an auto size between both insets keeps its own size (CSS 2
        // §10.3.8 / §10.6.5) instead of filling the containing block; its own size is not resolved here: Unknown.
        const replacedBox = !box.pseudo && ['img', 'svg', 'iframe', 'video', 'audio', 'canvas', 'input', 'select', 'textarea', 'embed', 'object'].includes(box.tag);
        const sized = (start: string, end: string, size: string, edges: string[]) => {
          const set = (side: string) => style[side] !== undefined && style[side] !== 'auto';
          if (!set(start) || !set(end)) return;
          if (style[size] === 'auto') {
            const own = style['box-sizing'] === 'content-box' ? edges.flatMap(edge => [style[`padding-${edge}`], style[`border-${edge}`]]).filter(v => v && !['0', '0px', 'ua'].includes(v)) : [];
            // px margins (negative too) are taken off the room as well (CSS 2 §10.3.7: auto width = containing block −
            // insets − margins − padding and border); other margins stay in the style and are Unknown in validate.
            const margins = edges.map(edge => style[`margin-${edge}`]).filter(v => v !== undefined && absoluteMarginText(v));
            const minus = [style[start], style[end], ...own, ...margins].filter(v => !['0', '0px'].includes(String(v)));
            const terms = minus.map(v => String(v).startsWith('-') ? `+ ${String(v).slice(1)}` : `- ${v}`).join(' ');
            style = { ...style, [size]: minus.length ? `calc(100% ${terms})` : '100%', [end]: 'auto' };
          } else style = { ...style, [end]: 'auto' };
        };
        // Which inline inset is ignored follows the containing block's direction, not the box's own (CSS 2 §10.3.7):
        // the nearest positioned (or transformed) ancestor for an absolute box, the nearest transformed one for a fixed
        // box; else the viewport, whose direction is the principal one (CSS Writing Modes 3 §8: body's, else html's),
        // read only where html and body agree. Not knowing it matters only when the axis is over-constrained: an
        // explicit width, or a max-width or min-width that may clamp the auto width between the insets.
        const set = (side: string) => style[side] !== undefined && style[side] !== 'auto';
        const container = ancestors.findLast(a => a.style && (style.$fixed ? containsFixed(a.style) : (a.style.position !== 'static' || containsFixed(a.style))));
        const top = ancestors.filter(a => a.box?.documentRoot || (a.box?.tag === 'body' && ancestors[ancestors.indexOf(a) - 1]?.box?.documentRoot)).map(a => a.style?.direction);
        const containerDirection = container ? container.style.direction : top.length && top.every(d => d === top[0]) && ancestors[0]?.box?.documentRoot ? top[0] : undefined;
        const replacedAxis = [['left', 'right', 'inline-size', 'width'], ['top', 'bottom', 'block-size', 'height']].find(([a, b, size]) => replacedBox && set(a) && set(b) && style[size] === 'auto');
        const undecided = replacedAxis ? `${box.label}: a replaced element with ${replacedAxis[0]} and ${replacedAxis[1]} and an auto ${replacedAxis[3]} keeps its own size, which is not modeled here; give it an explicit ${replacedAxis[3]}`
          : !['ltr', 'rtl'].includes(containerDirection!) && set('left') && set('right') && (style['inline-size'] !== 'auto' || String(style['max-inline-size'] ?? 'none') !== 'none' || !['auto', '0', '0px', 'ua'].includes(String(style['min-inline-size'] ?? 'auto')))
            ? `${box.label}: an absolute box with left, right and a width (or a max-width or min-width) is over-constrained, and which inset is ignored follows its containing block's direction, which is not known here` : null;
        // The layout is Unknown there; the style-only walk (readingStyles) still reads the box and its descendants, with
        // its declared insets and sizes (no inset-derived size it does not model).
        if (undecided && !readingStyles) throw Object.assign(new Error(undecided), { code: 'U_LAYOUT_CSS', box });
        // width: fit-content between two insets is sized against the room both leave (CSS Sizing 3 §3.2), not
        // over-constrained as a px width is: not modeled. (With one inset it is the shrink-to-fit width, below.)
        // A button with an auto width there is shrink-to-fit (HTML "button layout"; measured): the same, not modeled.
        if (set('left') && set('right') && !box.pseudo && buttonLikeBox(box) && String(style['inline-size']) === 'auto' && !readingStyles) throw Object.assign(new Error(`${box.label}: a button with an auto width between left and right is shrink-to-fit (it does not fill the room between them), which is not modeled; give it a width`), { code: 'U_LAYOUT_CSS', box });
        if (set('left') && set('right') && String(style['inline-size']) === 'fit-content' && !readingStyles) throw Object.assign(new Error(`${box.label}: width: fit-content with both left and right is sized against the room between them, which is not modeled`), { code: 'U_LAYOUT_CSS', box });
        if (!undecided) {
          const rtl = (containerDirection ?? style.direction) === 'rtl';
          sized(rtl ? 'right' : 'left', rtl ? 'left' : 'right', 'inline-size', ['left', 'right']);
          sized('top', 'bottom', 'block-size', ['top', 'bottom']);
        }
        // An auto width left after the insets shrinks to fit its content; under inline-size containment
        // (container-type: inline-size / size) the content counts for nothing, so it is its padding and border.
        if (style['inline-size'] === 'auto' && ['inline-size', 'size'].includes(style['container-type']) && String(style['contain-intrinsic-inline-size'] ?? 'none') === 'none') {
          const sides = ['left', 'right'].flatMap(side => [style[`padding-${side}`], style[`border-${side}`]]).map(v => v === 'ua' || v === undefined ? '0' : String(v));
          if (sides.every(v => /^(?:0|\d+(?:\.\d+)?px)$/.test(v))) {
            const edges = sides.reduce((total, v) => total + (v === '0' ? 0 : Number(v.slice(0, -2))), 0);
            style = { ...style, 'inline-size': style['box-sizing'] === 'content-box' ? '0px' : `${edges}px`, $containerCollapse: true } as any;
          }
        }
      }
      // A line-clamped text leaf (-webkit-box, vertical, -webkit-line-clamp: N): a block whose height is at most N lines.
      if (style.display === '-webkit-box' && !box.pseudo) {
        if (style['box-orient'] !== 'vertical' || !/^\d+$/.test(style['line-clamp']) || !box.text || (box.children ?? []).length || !/^\d+(?:\.\d+)?px$/.test(style['line-height'])) throw Object.assign(new Error(`${box.label}: display: -webkit-box is modeled as a line clamp of a text leaf (-webkit-box-orient: vertical, -webkit-line-clamp: N, a px line-height)`), { code: 'U_LAYOUT_CSS' });
        style = derived(style, 'lineClamp', (style: Styles) => ({ ...style, display: 'block', $lineClamp: Number(style['line-clamp']) }));
      }
      // An img's width/height attributes are presentational hints (below every author rule) for its width and height,
      // and set its aspect-ratio to auto w / h (HTML rendering §15.4.3; measured).
      const chosen = pictureSources.find((source: any) => !source.condition || activeContext(contexts.get(source.condition)));
      if (chosen?.undecodable && !readingStyles) throw Object.assign(new Error(`${box.label}: a picture source of type ${chosen.facts.type} may not be decoded`), { code: 'U_LAYOUT_IMAGE' });
      const declaring = chosen?.undecodable ? pictureSources.find((source) => !source.undecodable && (!source.condition || activeContext(contexts.get(source.condition)))) : chosen;
      if (emit && pictureSources.length) {
        const use = sourceUse.get(box.path) ?? { box, sources: pictureSources, chosen: new Set(), active: new Set() };
        sourceUse.set(box.path, use);
        if (chosen) use.chosen.add(pictureSources.indexOf(chosen));
        pictureSources.forEach((source, i: number) => { if (!source.condition || activeContext(contexts.get(source.condition))) use.active.add(i); });
      }
      // A selected source with width or height attributes is the image's dimension source; else the img's own.
      const imageFacts = chosen ? { ...((chosen.facts.width !== undefined || chosen.facts.height !== undefined) ? { width: chosen.facts.width, height: chosen.facts.height } : { width: box.imageSize?.width, height: box.imageSize?.height }), src: chosen.src } : box.imageSize && { ...box.imageSize, src: loadedSource(box.imageSize.srcset, box.imageSize.src) };
      // video: its width/height attributes are size hints and aspect-ratio auto w / h too (HTML rendering §15.4.3).
      // An iframe is a replaced box of 300×150 by default (its width/height attributes are presentational hints) with
      // no natural aspect ratio: an auto height stays 150px whatever its width, unless aspect-ratio sizes it.
      if (box.tag === 'iframe' && !box.pseudo && style.display === 'block') {
        // (An invalid attribute is no hint: the default size; a percentage one is a CSS percentage.)
        const hint = (v: any) => v === 'invalid' ? undefined : v, percent = (v: string) => typeof v === 'string' && v.endsWith('%');
        const w = hint(box.imageSize?.width), hgt = hint(box.imageSize?.height);
        if (style['inline-size'] === 'auto' && !style.$sources['inline-size'] && (w === undefined || Number.isFinite(w) || percent(w))) style = { ...style, 'inline-size': percent(w) ? w : `${w ?? 300}px` };
        if (style['block-size'] === 'auto' && !style.$sources['block-size'] && (hgt === undefined || Number.isFinite(hgt) || percent(hgt)) && (style['aspect-ratio'] === 'auto' || !style.$sources['aspect-ratio']))
          style = { ...style, 'block-size': percent(hgt) ? hgt : `${hgt ?? 150}px`, ...(hgt === undefined && style.$sources['inline-size'] ? { $embedDefaultHeight: true } : {}) } as any;
      }
      // An inline svg (a replaced box, measured in Chromium): width/height attributes are presentational hints; with a
      // width its height is the height attribute, else width × the viewBox ratio, else 150px; with only a height its
      // width is height ÷ the ratio, else 300px; with neither, a viewBox fills the grid area (ratio height) and no
      // viewBox is 300×150. Stretch-fit in a flex container is not modeled.
      if (box.tag === 'svg' && !box.pseudo) {
        const facts = box.svgSize ?? {}, vb = facts.viewBox;
        if ([facts.width, facts.height].includes('dynamic') || vb === 'dynamic') throw Object.assign(new Error(`${box.label}: an svg with a dynamic width, height or viewBox is not modeled`), { code: 'U_LAYOUT_ELEMENT', box });
        if (style.display === 'inline') style = { ...style, display: 'block' };
        // The color its shapes are drawn in: a shape's own fill/stroke attribute, else author CSS on the svg, else the
        // svg's attribute, else the inherited value (initial fill black, stroke none). Fill wins if both paint.
        {
          const paint = facts.paint ?? {}, value = (key: string) => {
            const shape = paint[key === 'fill' ? 'shapeFill' : 'shapeStroke'];
            if (shape === 'mixed' || shape === 'dynamic') return 'dynamic';
            const v = shape ?? (style.$sources[key] ? style[key] : paint[key] ?? style[key]);
            return String(v).toLowerCase() === 'currentcolor' ? style.color : v;
          };
          const fill = value('fill'), stroke = value('stroke');
          style = { ...style, $iconPaint: [fill, stroke].includes('dynamic') ? 'dynamic' : fill !== 'none' && stroke !== 'none' && String(fill) !== String(stroke) ? 'dynamic' : fill !== 'none' ? fill : stroke };
        }
        const authored = (key: string) => style.$sources[key] && style[key] !== 'auto';
        if (!authored('inline-size') && facts.width) style = { ...style, 'inline-size': facts.width };
        if (!authored('block-size') && facts.height) style = { ...style, 'block-size': facts.height };
        const w = style['inline-size'], h = style['block-size'], ratio = vb ? `${vb.width}/${vb.height}` : null;
        const parentDisplay = ancestors.at(-1)?.style?.display;
        if (w !== 'auto' && h === 'auto') style = ratio && !authored('aspect-ratio') ? { ...style, 'aspect-ratio': ratio } : authored('aspect-ratio') ? style : { ...style, 'block-size': '150px' };
        else if (w === 'auto' && h !== 'auto') {
          if (!/^\d+(?:\.\d+)?px$/.test(h)) throw Object.assign(new Error(`${box.label}: an svg sized by a non-px height alone is not modeled`), { code: 'U_LAYOUT_ELEMENT', box });
          style = { ...style, 'inline-size': vb ? `${+(parseFloat(h) * vb.width / vb.height).toFixed(6)}px` : '300px', ...(vb ? {} : { $svgDefaultWidth: true }) } as any;
        } else if (w === 'auto' && h === 'auto') {
          if (vb && !['grid', 'inline-grid'].includes(parentDisplay!)) throw Object.assign(new Error(`${box.label}: an unsized svg with a viewBox fills its container; outside a grid area that is not modeled`), { code: 'U_LAYOUT_ELEMENT', box });
          style = { ...(vb ? { ...style, 'inline-size': '100%', 'aspect-ratio': ratio } : { ...style, 'inline-size': '300px', 'block-size': '150px', $svgDefaultWidth: true }), $svgUnsized: vb ? 'fills' : 'default' } as any;
        }
      }
      // E_LAYOUT_IMAGE_SIZE_UNDECLARED (rules/image-size-declared.ts): judged on the author's declarations and the
      // attributes in effect, before the attributes and the file's size are applied below; reported by the style walk.
      if (['img', 'video'].includes(box.tag) && !box.pseudo) {
        const dimensionsOf = (source: any) => source && (source.facts.width !== undefined || source.facts.height !== undefined) ? { width: source.facts.width, height: source.facts.height } : box.imageSize;
        const undeclared = undeclaredImageSize(style, declaring === chosen ? imageFacts ?? box.imageSize : dimensionsOf(declaring), { ancestors, dynamicStyle: box.imageSize?.dynamicStyle === true });
        if (undeclared) style = { ...style, $imageUndeclared: undeclared };
      }
      if (['img', 'video'].includes(box.tag) && imageFacts && !box.pseudo) {
        const { width: w, height: hgt } = imageFacts;
        if (Number.isFinite(w) && style['inline-size'] === 'auto' && !style.$sources['inline-size']) style = { ...style, 'inline-size': `${w}px`, ...(!style.$sources['max-inline-size'] ? { $widthFromAttribute: w } : {}) };
        if (Number.isFinite(hgt) && style['block-size'] === 'auto' && !style.$sources['block-size']) style = { ...style, 'block-size': `${hgt}px` };
        // A percentage attribute (width="40%") is a percentage hint (HTML's rules for dimension values; measured).
        if (typeof w === 'string' && w.endsWith('%') && style['inline-size'] === 'auto' && !style.$sources['inline-size']) style = { ...style, 'inline-size': w };
        if (typeof hgt === 'string' && hgt.endsWith('%') && style['block-size'] === 'auto' && !style.$sources['block-size']) style = { ...style, 'block-size': hgt };
        const fromAttributes = Number.isFinite(w) && Number.isFinite(hgt) && w > 0 && hgt > 0 && style['aspect-ratio'] === 'auto' && !style.$sources['aspect-ratio'];
        if (fromAttributes) style = { ...style, 'aspect-ratio': `auto ${w}/${hgt}` };
        // The loaded image's natural size (a static file read at build time) against what was reserved before it loads.
        // Several density candidates without a device pixel ratio: decided only when every candidate file has one ratio.
        if (imageFacts.src?.candidates) {
          const sizes = imageFacts.src.candidates.map((url: any) => options.images?.[url]);
          if (sizes.every(Boolean) && sizes.some((size: any) => size.width * sizes[0].height !== size.height * sizes[0].width)) throw Object.assign(new Error(`${box.label}: its srcset candidates have different ratios, so its loaded height depends on the device pixel ratio; give the devicePixelRatios option`), { code: 'U_LAYOUT_IMAGE' });
          imageFacts.src = sizes.every(Boolean) ? imageFacts.src.candidates[0] : 'dynamic';
        }
        const natural = typeof imageFacts.src === 'string' ? options.images?.[imageFacts.src] : undefined;
        // Issue #55: the attributes' ratio holds only until the file loads (then the file's natural ratio wins: width="120"
        // height="30" at a 24px height is 96px wide before load and 24px after for a square file, measured in #54). Without
        // the file's size it is taken as the file's only under trustImageAttributes; otherwise the img has no known ratio,
        // so whatever depends on it (an auto height, a width from a height, the distortion check) is Unknown. Sizes that
        // do not use it (both axes definite) are unaffected.
        const untrusted = box.tag === 'img' && fromAttributes && !natural && !options.trustImageAttributes;
        if (untrusted) style = { ...style, 'aspect-ratio': 'auto', $untrustedImageRatio: { ratio: `${w}/${hgt}`, dynamic: typeof imageFacts.src !== 'string' || imageFacts.src === 'dynamic' } } as any;
        else if (box.tag === 'img' && fromAttributes && !natural) trustedImageAttributes.add(box.label);
        if (style['block-size'] === 'auto' && natural) {
          const reserved = /^auto (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(style['aspect-ratio']);
          if (style['aspect-ratio'] === 'auto') style = { ...style, 'aspect-ratio': `auto ${natural.width}/${natural.height}`, $imageUnreserved: { ...natural, src: imageFacts.src } };
          else if (reserved && Number(reserved[1]) * natural.height !== Number(reserved[2]) * natural.width) style = { ...style, $imageRatioMismatch: { src: imageFacts.src, natural, reserved: `${reserved[1]}/${reserved[2]}` } } as any;
        }
        // The ratio an img's picture is drawn at (its file's size, else its width/height attributes), for object-fit: fill.
        // A box with aspect-ratio auto … and an auto size follows the loaded file, so it cannot stretch it.
        const drawn = natural ?? (options.trustImageAttributes && Number.isFinite(w) && Number.isFinite(hgt) && w > 0 && hgt > 0 ? { width: w, height: hgt } : null);
        // (After the width from the ratio: once that width is fixed, a max-width can cap it while the height stays, so the
        // box no longer follows the picture and the distortion check compares the drawn box.)
        if (box.tag === 'img' && style['inline-size'] === 'auto') style = imageWidthFromRatio(style, natural, ancestors.at(-1)?.style, !chosen && box.imageSize?.srcset === undefined);
        if (box.tag === 'img' && drawn) style = { ...style, $imageRatio: { width: drawn.width, height: drawn.height, basis: natural ? 'file' : 'attributes', follows: /^auto\b/.test(style['aspect-ratio']) && (style['inline-size'] === 'auto' || style['block-size'] === 'auto') } } as any;
      }
      // reportControlStyles: the style a field's default width is measured under (contract.control), for the caller that
      // measures it; {varied: true} where it differs across the domain.
      if (options.reportControlStyles && !state && isSizedField(box)) {
        const seen = controlStyles.get(box.path), facts = { style: controlStyle(style), width: String(style['inline-size']) };
        controlStyles.set(box.path, seen && (seen.varied || JSON.stringify(seen) !== JSON.stringify(facts)) ? { varied: true } : facts);
      }
      if (box.contract?.control && isSizedField(box)) style = withControlWidth(style, ancestors.at(-1)?.style, box.tag, box.contract.control);
      // A user-agent checkbox or radio (appearance auto, size and minimum untouched): Chromium draws it 13×13 border-box
      // (measured). Laid out at that size for the accessibility checks; SC 2.5.8/2.5.5 exempt it. Padding and border do
      // not change that box (F42, measured in Chromium, Firefox and WebKit: same size, same position after it).
      if (options.accessibility && !box.pseudo && box.tag === 'input' && ['checkbox', 'radio'].includes(box.inputType!) && style.appearance === 'auto' && ['ua', 'inline-block', 'block'].includes(style.display)
        && ['inline-size', 'block-size'].every(key => style[key] === 'auto') && ['min-inline-size', 'min-block-size'].every(key => ['ua', 'auto'].includes(style[key])))
        style = { ...style, appearance: 'none', display: 'block', 'box-sizing': 'border-box', 'inline-size': '13px', 'block-size': '13px', 'min-inline-size': 'auto', 'min-block-size': 'auto', ...Object.fromEntries(['left', 'right', 'top', 'bottom'].flatMap(side => [[`padding-${side}`, '0'], [`border-${side}`, '0']])), $uaControl: true } as any;
      // F30 (emitted with or without emit: a display: none child is never laid out again): display: contents on a replaced element or form control computes to none (css.ts): the control vanishes.
      if (style.$contentsRemoved && !layoutWarnings.some(w => w.code === 'W_LAYOUT_CONTENTS_REMOVED' && w.path === box.path))
      layoutWarnings.push({ code: 'W_LAYOUT_CONTENTS_REMOVED', severity: 'warning', box: box.label, path: box.path, ...(style.$sources?.display ? { css: [{ property: 'display', file: style.$sources.display.file, line: style.$sources.display.line, selector: style.$sources.display.selector }] } : {}),
        message: `${box.label}: display: contents on <${box.tag}> acts as display: none (a replaced element or form control has no children to show in its place), so it is not rendered at all. Use display: block (or inline-block), or put display: contents on a wrapper` });
      // F68 (emitted with or without emit, as F30: a display: none box is never laid out).
      if (style.$hiddenInputDisplay && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === box.path && w.properties.includes('display')))
      layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: box.label, path: box.path, properties: ['display'], ...(style.$sources?.display ? { css: [{ property: 'display', file: style.$sources.display.file, line: style.$sources.display.line, selector: style.$sources.display.selector }] } : {}),
        message: `${box.label}: display: ${style.$hiddenInputDisplay} has no effect on an input type=hidden (the browser's display: none !important always wins). Use another input type to show a field` });
      // F129 (emitted with or without emit, as F30: a closed dialog is display: none and never laid out).
      if (box.tag === 'dialog') dialogMarginReset(box, style);
      if (emit) for (const entry of style.$invalid) invalidSubstitutions.push({ box: box.label, path: box.path, property: entry.property, longhands: entry.longhands, css: { file: entry.file, line: entry.line }, reason: entry.code === 'U_LAYOUT_VARIABLE_CYCLE' ? 'cycle' : 'guaranteed-invalid', message: entry.message, resolution: 'unset', ...ranges(r) });
      if (emit) for (const [condition, compiled] of contexts) if (condition.kind === 'container') {
        queries.push({ box: box.label, path: box.path, name: condition.name, target: compiled.target, targetPath: compiled.path, matched: activeContext(compiled), ...ranges(r) });
        queryFacts.push({ condition, target: compiled.target, box: box.label, matched: activeContext(compiled), region: r });
      }
      if (style.transform !== 'none' && !box.pseudo) { if (untransformed) style = { ...style, transform: 'none' }; else sawTransform = true; }
      return { region: r, style };
      });
    });
  }
  const maximum = (region: Region, a: Expression, b: Expression) => {
    const p = partition(region, diff(a, b), '>=');
    return [...p.yes.map(region => ({ region, value: a })), ...p.no.map(region => ({ region, value: b }))];
  };
  const clamp = (region: Region, value: Expression) => maximum(region, value, scalar(0));
  // The block-per-inline factor of an aspect-ratio (h / w), or null for auto.
  const ratioOf = (style: Styles) => { const m = /(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(String(style['aspect-ratio'] ?? 'auto')); return m ? div(q(m[2]), q(m[1])) : null; };
  const minimumOf = (region: Region, a: Expression, b: Expression) => {
    const p = partition(region, diff(b, a), '>=');
    return [...p.yes.map(region => ({ region, value: a })), ...p.no.map(region => ({ region, value: b }))];
  };
  // A box paints when it has a border or a background (vlmkit's painted-parent filter).
  const bordered = (style: Styles) => ['left','right','top','bottom'].some(side => cmp(px(style[`border-${side}`]), zero) > 0);
  const backgrounded = (style: Styles) => style['background-image'] !== 'none' ||
    !/^(?:transparent|initial|unset|revert|rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*0\s*\)|#(?:[\da-f]{3}0|[\da-f]{6}00)|hsla\([^)]*,\s*0\s*\))$/.test(style['background-color']);
  const paints = (style: Styles) => bordered(style) || backgrounded(style);
  // The page flow: html, and body under it, hand the content that passes their box on the block axis to the viewport's
  // scroll (body's overflow goes to html's, html's visible, auto or scroll to the viewport's; CSS Overflow 3 §3.3), so
  // html, body { height: 100% } with a longer page is the page scroll (measured in the three browsers, e2e
  // layout-page-scroll), not content spilling out of a box. Not where html's overflow-y is hidden or clip (the rest
  // cannot be scrolled to), nor for a box that paints its own edge there: a border, or a body background beside html's
  // (body's background alone goes to the canvas; html's always does), which would be seen cut at the box's height.
  // pageExtents: the bottom of the content of each page-flow box laid out under the current html, in page coordinates
  // (null where its position is not known), which the root's check (finish) holds against the viewport.
  const pageFlow = (box: Box, style: Styles, available: Available, parents: Ancestor[]) => {
    // (Content aligned towards the end (center, end) passes the box's start too, which cannot be scrolled to:
    // page-start-unreachable.)
    if (bordered(style) || box.pseudo || ['justify-content', 'align-content', 'align-items'].some(key => /^(?:center|end|flex-end|unsafe\b)/.test(String(style[key] ?? '')))) return false;
    if (box.documentRoot && available.root) return !['hidden', 'clip'].includes(style['overflow-y']);
    const parent = parents.at(-1);
    return box.tag === 'body' && parents.length === 1 && Boolean(parent?.pageFlow) && style['overflow-y'] === 'visible' && ['static', 'relative'].includes(style.position) && !style.$fixed
      && !(backgrounded(style) && backgrounded(parent!.style));
  };
  const pageExtents: any[] = [];
  // The scrollbar frames of a box (scrollbarFrames), each with the region it holds in. The root's vertical scrollbar
  // under overflow-y: auto (not a stable gutter) shows only where the page is taller than the viewport (measured in
  // Chromium and WebKit, e2e layout-root-scrollbar): the frame without it holds where the page laid out without it fits,
  // the frame with it where that page overflows. The root's finish records, per frame, where the page fits, overflows,
  // or has a bottom that is not known (record). Where the frame with the scrollbar fits again (the narrower page is
  // shorter: a box whose height follows its width), and where the bottom is not known, whether the scrollbar shows is
  // not decided: U_LAYOUT_SCROLLBAR. The root's frames tag their rows (geometry, sizes, scrollbars) with $frame, so the
  // integrity rules compare a box with its parent in the same frame only; the frames without the scrollbar have their
  // rows cut to where they hold once all frames are laid out. Without a viewport height (no block axis), every frame
  // holds everywhere (the conservative model).
  const minus = (regions: any, cuts: any[]) => regions.flatMap((r: Region) => cuts.reduce((pieces, cut) => pieces.flatMap((piece: Region) => subtract(piece, cut)), [r]));
  const disjoint = (regions: any[] | (Region | null)[]) => regions.reduce((pieces, r) => [...pieces, ...minus([r], pieces)], []);
  const marks = () => ({ geometry: geometry.length, sizes: sizes.length, scrollbars: scrollbars.length });
  const hidden = (row: Row, key: string, value: string) => Object.defineProperty(row, key, { value, enumerable: false, writable: true, configurable: true });
  function* viewportFrames(box: Box, style: Styles, available: Available, region: Region, emit: boolean) {
    const frames = scrollbarFrames(style, scrollbarProfile, box.documentRoot);
    if (!box.documentRoot || !available.root || frames.length < 2) { for (const frame of frames) yield { frame }; return; }
    const conditional = Boolean(emit && available.block && frames.some(frame => frame.inlineSize === 0) && frames.some(frame => frame.inlineSize > 0));
    const start = marks(), records = new Map(), holds = new Map(), undecided: any[] = [], refits: Region[] = [];
    const tag = (key: string, from: { geometry: number; sizes: number; scrollbars: number; }, frameRegion: Region) => {
      for (const row of [...geometry.slice(from.geometry), ...sizes.slice(from.sizes)]) if (!('$frame' in row)) hidden(row, '$frame', key);
      for (const row of scrollbars.slice(from.scrollbars)) if (!('$frame' in row)) { hidden(row, '$frame', key); hidden(row, '$region', frameRegion as any); }
    };
    for (const frame of frames) {
      const key = `${frame.inlineSize}/${frame.blockSize}`;
      if (!conditional) { const from = marks(); yield { frame }; tag(key, from, region); continue; }
      const record = { fits: [], overflows: [], undecided: [] };
      if (frame.inlineSize === 0) {
        const from = marks();
        records.set(frame.blockSize, record);
        yield { frame, record };
        tag(key, from, region);
        holds.set(key, record.fits);
        undecided.push(...record.undecided);
        continue;
      }
      // The frame with the scrollbar, where the page without it overflows.
      for (const piece of records.get(frame.blockSize)?.overflows ?? []) { const from = marks(); yield { frame, record, region: piece }; tag(key, from, piece); }
      refits.push(...record.fits);
      undecided.push(...record.undecided);
    }
    if (!conditional) return;
    // The rows of the frames without the scrollbar are cut to where their page fits.
    const cut = (list: any[], from: number, regionOf: any, place: any) => {
      const kept = [];
      for (const row of list.slice(from)) {
        const pieces = holds.get(row.$frame), own = regionOf(row);
        if (!pieces || !own) { kept.push(row); continue; }
        let first = true;
        for (const piece of pieces) {
          const r = intersect(own, piece);
          if (!r) continue;
          let out = row;
          if (!first) { out = { ...row }; for (const key of ['$frame', '$shown', '$region']) if (key in row) hidden(out, key, row[key]); }
          kept.push(place(out, r));
          first = false;
        }
      }
      list.splice(from, list.length - from, ...kept);
    };
    cut(geometry, start.geometry, (row: Row) => row.region, (row: Row, r: Region) => Object.assign(row, { region: r }));
    cut(sizes, start.sizes, (row: Row) => row.$shown?.region, (row: Row, r: Region) => { Object.assign(row, ranges(r)); row.$shown = { ...row.$shown, region: r }; return row; });
    cut(scrollbars, start.scrollbars, (row: Row) => row.$region, (row: Row, r: Region) => { Object.assign(row, ranges(r)); row.$region = r; return row; });
    const bar = `${scrollbarProfile!.name ?? 'classic'} scrollbar (${scrollbarProfile!.inlineSize}px)`, keepIt = 'set html { overflow-y: scroll } or scrollbar-gutter: stable to keep the scrollbar either way';
    const undecidedAt = (regions: any[], why: string) => { for (const r of disjoint(regions)) diagnostics.push({ code: 'U_LAYOUT_SCROLLBAR', severity: 'unknown', box: box.label, path: box.path, source: box.source,
      message: `${box.label} has overflow-y: auto, and whether the page's ${bar} shows is not decided here: ${why}; ${keepIt}`, ...ranges(r) }); };
    undecidedAt(minus(refits, undecided), 'the page is taller than the viewport without the scrollbar and fits with it (it is shorter when narrower)');
    undecidedAt(undecided, 'where the page ends is not known');
  }
  // Flex sizes: constants compared without splitting a region.
  const constantLess = (a: Expression, b: Expression) => cmp(evaluate(a, { x: zero, y: zero }), evaluate(b, { x: zero, y: zero })) < 0 && cmp(a.x, zero) === 0 && cmp(a.y, zero) === 0 && cmp(b.x, zero) === 0 && cmp(b.y, zero) === 0;
  const maximumConstant = (a: Expression, b: Expression) => { if ([a, b].some(v => cmp(v.x, zero) || cmp(v.y, zero))) throw flexUnknown('A content-dependent minimum with a different base is outside the subset'); return constantLess(a, b) ? b : a; };
  function intrinsic(box: Box, content: Expression, region: Region) {
    const value = box.contract?.intrinsicBlockSize;
    if (typeof value === 'number') return [{ region, value: scalar(value) }];
    if (Array.isArray(value)) {
      let states: any = [{ region, value: null }];
      for (const entry of value) states = states.flatMap((state: Piece<Expression | string | null>) => {
        const p = partition(state.region, diff(content, scalar(entry.atLeastInlineSize)), '>=');
        return [...p.yes.map(region => ({ region, value: entry.blockSize === null ? (entry.exceeds ? { exceeds: entry.exceeds } : 'undetermined') : scalar(entry.blockSize) })), ...p.no.map(region => ({ ...state, region }))];
      });
      for (const state of states) {
        const bound = box.contract!.textMetrics?.linesBound;
        if (!state.value) unknown('U_LAYOUT_INTRINSIC', 'Intrinsic block profile does not cover the available inline size', undefined, box);
        // lines: N (adapter-core/src/lines-bound.mjs): a string of the domain takes more lines here (decided), or the
        // bound is not tight here (Unknown).
        else if (state.value.exceeds) { const r = ranges(state.region); if (!diagnostics.some((d: any) => d.code === 'E_LAYOUT_TEXT_LINES' && d.path === box.path && JSON.stringify(d.range) === JSON.stringify(r.range))) diagnostics.push({ code: 'E_LAYOUT_TEXT_LINES', severity: 'error', box: box.label, path: box.path, source: box.source, ...r, lines: bound.lines, witness: state.value.exceeds.text, message: `${box.label} takes ${state.value.exceeds.lines} lines at viewport ${r.range.min}px to ${r.range.max}px with ${JSON.stringify(state.value.exceeds.text)}, more than the ${bound.lines} its lines: ${bound.lines} allows (any string of its max-length may be shown)` }); }
        else if (state.value === 'undetermined' && bound) { const r = ranges(state.region).range; unknown('U_LAYOUT_TEXT_LINES', `${box.label}: whether every string of its max-length fits ${bound.lines} lines is not decided at viewport ${r.min}px to ${r.max}px (the bound is not tight there; every one fits from a content width of ${bound.provenFrom}px)`, undefined, box); }
        else if (state.value === 'undetermined') { const r = ranges(state.region).range; unknown('U_LAYOUT_INTRINSIC', `The line count is not known at this width: it depends on how Chromium sets the line ends (a line may fit or not within the rounding of its measured width; text-spacing-trim may set a closing bracket half-width; kerning across a break or an element edge may or may not count; content languages may disagree)${r ? ` for viewport width ${r.minExact}..${r.maxExact}` : ''}`, undefined, box); }
      }
      return states.filter((state: any) => state.value && state.value !== 'undetermined' && !state.value.exceeds);
    }
    if (box.text) throw new Error('Automatic text height needs an intrinsicBlockSize contract');
    return [{ region, value: scalar(0) }];
  }
  // Remove what was recorded for a box and its descendants (rows, sizes, findings and the errors and warnings on them)
  // when its own layout turns out Unknown after they were recorded.
  function dropSubtree(box: Box) {
    const within = (path: string | undefined) => path === box.path || String(path ?? '').startsWith(`${box.path}/`);
    for (const list of [geometry, sizes, findings, checks, overhangs, waived, scrollbars]) for (let i = list.length - 1; i >= 0; i--) if (within(list[i]?.path)) list.splice(i, 1);
    for (const list of [diagnostics, layoutWarnings]) for (let i = list.length - 1; i >= 0; i--) if (list[i]?.severity !== 'unknown' && within(list[i]?.path)) list.splice(i, 1);
  }
  const hiddenBoxes: any[] = [];
  function recordHidden(box: Box, region: Region, emit: boolean) {
    if (options.reportHiddenBoxes && emit && !box.pseudo) hiddenBoxes.push({path:box.path, ...ranges(region)});
  }
  // An unreserved img whose load moves nothing (measured in the three browsers, e2e layout-cls-facts): the only content
  // of an in-flow parent whose size does not follow its content: a definite height, and a definite width or the width of
  // a block-level box in block flow. The image comes in (clipped or overflowing, which the fit checks report), and no
  // box changes position. A sibling, text or generated content beside it, or a parent sized by its content, moves.
  function sealedImage(box: Box, style: Styles, region: Region, parents: Ancestor[]) {
    const parent = parents.at(-1);
    if (!parent || box.pseudo || !['static', 'relative'].includes(style.position) || style.$fixed) return false;
    const p = parent.box, ps = parent.style;
    if ((p.children ?? []).length !== 1 || p.text || p.inline?.length || !parent.block) return false;
    const content = (key: string) => /^(?:auto|none|min-content|max-content|fit-content|stretch)/.test(String(ps[key] ?? 'auto'));
    if (content('block-size') || ['min-block-size', 'max-block-size', 'min-inline-size', 'max-inline-size'].some(key => /content/.test(String(ps[key] ?? '')))) return false;
    const gps = parents.at(-2)?.style;
    const blockLevel = (ps.$blockFlow || ['block', 'list-item', 'grid', 'flex', 'flow-root'].includes(ps.display)) && Boolean(gps?.$blockFlow || ['block', 'list-item'].includes(gps?.display!)) && ['static', 'relative'].includes(ps.position) && !ps.$fixed && [undefined, 'none'].includes(ps.float);
    if (content('inline-size') && !blockLevel) return false;
    return !['before', 'after'].some(kind => styles({ ...p, path: `${p.path}/${kind === 'before' ? -1 : p.children.length}`, label: `${p.label}::${kind}`, children: [], pseudo: kind, origin: p }, region, parents.slice(0, -1), ps, false, false, new Set([`::${kind}`]))
      .some(c => !['none', 'normal', undefined].includes(c.style.content) && c.style.display !== 'none'));
  }
  function validate(style: Styles, box: Box, region: Region, emit: boolean, available: Partial<Available> = {}, parentStyle: Styles | null = null, parents: Ancestor[] = []) {
    if (style.display === 'none') { recordHidden(box, region, emit); return false; }
    if(box.whitespace && !['normal','nowrap'].includes(style['white-space'])) throw new Error('Preserved whitespace needs explicit text geometry from the input adapter');
    if ((box.text || box.inline?.length) && !['normal', '0', '0px'].includes(style['word-spacing'] ?? 'normal'))
      throw Object.assign(new Error(`${box.label}: word-spacing: ${style['word-spacing']} in a text run is not modeled`), {code: 'U_LAYOUT_CSS'});
    // A px height on text whose font-size follows the user's default font size: a larger default makes the text
    // taller than the box, which then overflows it or clips it (min-height grows, so it is fine).
    // Visually hidden text (clipped to nothing, or a 1px box that hides its overflow) is meant not to be seen.
    const visuallyHidden = visuallyHiddenStyle(style);
    // A collapsed box (a closed accordion panel: a 0px padding box that does not show its block overflow) hides its text
    // on purpose at every font size, and the text of every box inside it (those it clips).
    // (A min-height other than 0 raises the used height: not collapsed.)
    const collapsed = (st: Styles) => ['0', '0px'].includes(String(st['block-size'])) && ['auto', '0', '0px'].includes(String(st['min-block-size'] ?? 'auto')) && ['top', 'bottom'].every(side => ['0', '0px'].includes(String(st[`padding-${side}`]))) && String(st['overflow-y'] ?? 'visible') !== 'visible';
    const hiddenByCollapse = collapsed(style) || clipChain(parents, style).some((p: Ancestor) => p.style && collapsed(p.style));
    // Dynamic content alone (the adapters render {expression} and component children as '…') may be text or an icon. An
    // inline icon (an svg or img) sits on the line's baseline under the strut, which grows with the default font size
    // too (measured in Chromium: a 12px inline svg in a 12px box that hides its overflow sits 2px down at a 16px default
    // and entirely below the box at 32px), so the warning stands, but it does not claim the content is text.
    const dynamicOnly = box.text && !box.inline?.length && box.textContent !== undefined && !/[^\s\u2026]/.test(String(box.textContent));
    if ((box.text || box.inline?.length) && !box.pseudo && emit && !visuallyHidden && !hiddenByCollapse && /^\d+(?:\.\d+)?px$/.test(String(style['block-size'])) && style.$sources?.['block-size'] && !layoutWarnings.some(w => w.code === 'W_LAYOUT_HEIGHT_FIXED_TEXT' && w.path === box.path)) {
      const size = String(style['font-size']);
      const keyword = /^(?:medium|small|large|x-small|x-large|xx-small|xx-large|xxx-large|smaller|larger|ua)$/.test(size);
      if (!/^\d+(?:\.\d+)?px$/.test(size) && (keyword || !unitContext.rootFontSize)) layoutWarnings.push({ code: 'W_LAYOUT_HEIGHT_FIXED_TEXT', severity: 'warning', box: box.label, path: box.path, blockSize: style['block-size'], fontSize: size,
        message: dynamicOnly
          ? `${box.label} has height: ${style['block-size']} and dynamic content (an expression or children, '…' here) whose line follows the user's default font size (font-size: ${size === 'ua' ? 'the UA default' : size}): text, or an inline icon on the text baseline, outgrows the box with a larger default and ${['hidden', 'clip'].includes(style['overflow-y']) ? 'is cut off' : 'overflows it'}. Use min-height (or padding) for text; give an icon display: block`
          : `${box.label} has height: ${style['block-size']} but its text follows the user's default font size (font-size: ${size === 'ua' ? 'the UA default' : size}): with a larger default the text outgrows the box and ${['hidden', 'clip'].includes(style['overflow-y']) ? 'is cut off' : 'overflows it'}. Use min-height (or padding) instead`, ...(dynamicOnly ? { content: 'dynamic' } : {}), ...ranges(region) });
    }
    // A px line-height on text whose font-size follows the user's default font size (no px root size and a
    // relative size, or a keyword such as medium): a larger default grows the glyphs, not the line, so wrapped lines
    // overlap. Unitless or em line-heights grow with the text.
    if ((box.text || box.inline?.length) && !box.pseudo && emit && /^\d+(?:\.\d+)?px$/.test(String(style['line-height'])) && !layoutWarnings.some(w => w.code === 'W_LAYOUT_LINE_HEIGHT_FIXED' && w.path === box.path)) {
      const size = String(style['font-size']);
      const keyword = /^(?:medium|small|large|x-small|x-large|xx-small|xx-large|xxx-large|smaller|larger|ua)$/.test(size);
      const scales = !/^\d+(?:\.\d+)?px$/.test(size) && (keyword || !unitContext.rootFontSize);
      if (scales) layoutWarnings.push({ code: 'W_LAYOUT_LINE_HEIGHT_FIXED', severity: 'warning', box: box.label, path: box.path, lineHeight: style['line-height'], fontSize: size,
        message: `${box.label} has line-height: ${style['line-height']} but font-size: ${size === 'ua' ? 'the UA default' : size}, which follows the user's default font size: with a larger default the text grows and the lines do not, so wrapped lines overlap. Use a unitless line-height (e.g. 1.5)`, ...ranges(region) });
    }
    // A font-size in viewport units alone (or mostly): page zoom shrinks the viewport in CSS px, so the text does not
    // grow with zoom; where 200% zoom shows it below twice its size it fails SC 1.4.4 unless it is resized otherwise.
    // Judged on the declaring element (descendants inherit the computed px). Evaluated at every whole px of width.
    if (!box.pseudo && emit && style.$sources?.['font-size'] && !layoutWarnings.some(w => w.code === 'W_LAYOUT_FONT_ZOOM' && w.path === box.path)) {
      const specified = String(style.$sources['font-size'].specified ?? '');
      const root = unitContext.rootFontSize ?? (/rem\b/.test(specified) ? undefined : 16);
      const f = root === undefined ? null : viewportFont(specified, typeof root === 'object' ? Number(number(root)) : Number(root));
      const heights = /vh|vmin|vmax/.test(specified) ? [options.viewport.height?.min, options.viewport.height?.max].filter(h => typeof h === 'number') : [600];
      if (f && heights.length) {
        const short = heights.flatMap(h => zoomShortfall(f, options.viewport, h));
        if (short.length) {
          const lo = Math.min(...short.map(r => r[0])), hi = Math.max(...short.map(r => r[1])), mid = Math.round((lo + hi) / 2), h = heights[0];
          layoutWarnings.push({ code: 'W_LAYOUT_FONT_ZOOM', severity: 'warning', box: box.label, path: box.path, fontSize: specified, intervals: short, range: { min: lo, max: hi, minInclusive: true, maxInclusive: true },
            message: `${box.label} has font-size: ${specified}: viewport units do not grow with page zoom, so at 200% zoom it shows at ${(2 * f(mid / 2, h / 2) / f(mid, h)).toFixed(2)}× (viewport ${mid}px), short of 2× (SC 1.4.4). Add a rem or px part that grows, e.g. max(…, 1rem) only where the vw part is below it, or clamp with rem bounds` });
        }
      }
    }
    // An absolute font-size on html or body replaces the user's default font size (the browser's font size setting):
    // the page's text no longer follows it (relative sizes, %, em, rem and the medium keyword do).
    // Judged by the value as written (after var() substitution): a rem or % size is resolved to px against the default
    // font size before this.
    if (['html', 'body'].includes(box.tag) && !box.pseudo && style.$sources?.['font-size'] && /^\d+(?:\.\d+)?(?:px|pt|pc|cm|mm|in|q)$/i.test(String(style['font-size']))
      && !/\d(?:rem|em|%|ex|ch|cap|ic|lh|rlh)\b|\d%|\b(?:xx?-small|small|medium|x{0,2}-?large|larger|smaller)\b/i.test(String(style.$sources['font-size'].substituted ?? style.$sources['font-size'].specified ?? '').replace(/"[^"]*"|'[^']*'/g, ''))
      && emit && !layoutWarnings.some(w => w.code === 'W_LAYOUT_ROOT_FONT_FIXED' && w.path === box.path))
      layoutWarnings.push({ code: 'W_LAYOUT_ROOT_FONT_FIXED', severity: 'warning', box: box.label, path: box.path, fontSize: style['font-size'],
        message: `${box.label} sets font-size: ${style['font-size']}, an absolute length: it replaces the user's default font size, so text no longer grows with the browser's font size setting. Use a percentage or rem (for example 100%)`, ...ranges(region) });
    // text-rendering: optimizeLegibility lays text out as auto does, except that WebKit then applies a font's Apple
    // Advanced Typography tables (morx, kerx, trak), which change widths in every script (measured,
    // e2e/layout-text-rendering.spec.mjs). Text measured from a font is decided only where the font is known to carry
    // none; a size the caller declared stands as declared.
    if ((box.text || box.inline?.length) && style['text-rendering'] === 'optimizelegibility') {
      const fonts = [box, ...(box.inline ?? [])].map(item => item.contract?.textMetrics?.font).filter(Boolean);
      if (fonts.some(font => font.aat !== false))
        throw Object.assign(new Error(`${box.label}: text-rendering: optimizeLegibility with a font that may carry Apple Advanced Typography tables (morx, kerx, trak), which WebKit applies under it and the text metrics do not`), { code: 'U_LAYOUT_CSS' });
    }
    // hyphens: auto hyphenates by the content language's dictionary (not modeled); with no language (no lang on the
    // element, an ancestor or the html element) browsers do not hyphenate, so it breaks like manual (measured).
    if ((box.text || box.inline?.length) && !box.pseudo && style.hyphens === 'auto') {
      if (style.$lang === '<dynamic>') throw Object.assign(new Error(`${box.label}: hyphens: auto with a dynamic lang`), { code: 'U_LAYOUT_CSS' });
      if (style.$lang) throw Object.assign(new Error(`${box.label}: hyphens: auto with lang ${style.$lang} breaks words by that language's hyphenation dictionary, which is not modeled`), { code: 'U_LAYOUT_CSS' });
      if (root.tag !== 'html') throw Object.assign(new Error(`${box.label}: hyphens: auto in a fragment: whether it hyphenates depends on the document's lang, which is not known here`), { code: 'U_LAYOUT_CSS' });
      if (emit && !layoutWarnings.some(w => w.code === 'W_LAYOUT_HYPHENS_NO_LANG' && w.path === box.path)) layoutWarnings.push({ code: 'W_LAYOUT_HYPHENS_NO_LANG', severity: 'warning', box: box.label, path: box.path,
        message: `${box.label} has hyphens: auto but no language (no lang attribute on it, an ancestor or html): browsers do not hyphenate it, and long words overflow or break as with hyphens: manual. Set lang on the html element`, ...ranges(region) });
    }
    // Text measured from a font file is drawn as measured only in the face the page's @font-face descriptors give that
    // weight, with no glyph synthesized and every character in its unicode-range (fontFaceMismatch; measured,
    // e2e/layout-font-synthesis.spec.mjs). A size the caller declared stands as declared.
    if (box.text || box.inline?.length) for (const item of [box, ...(box.inline ?? [])]) {
      const reason = item.contract?.textMetrics?.font ? fontFaceMismatch(fontFaces, item.contract.textMetrics) : null;
      if (reason) throw Object.assign(new Error(`${box.label}: ${reason}`), { code: 'U_LAYOUT_TEXT_FONT' });
    }
    if (box.contract?.wrapping) { const reason = wrappingMismatch(style, box.contract.wrapping); if (reason) throw Object.assign(new Error(`${box.label}: ${reason}`), { code: 'U_LAYOUT_TEXT_METRICS' }); }
    // Derived text metrics apply only to the exact font they were measured with.
    if (box.contract?.font) { const reason = textFontMismatch(style, box.contract.font, options.defaultFontSize, box.tag) ?? textLangMismatch(style.$lang, box.contract.textMetrics?.lang) ?? (box.contract.textMetrics?.kind === 'lines' ? textLinesMismatch(style, box.contract) : null); if (reason) throw Object.assign(new Error(reason), {code: 'U_LAYOUT_TEXT_FONT'});
      const browser = textBrowserMismatch(uaEngine, style, box.contract); if (browser) throw Object.assign(new Error(`${box.label}: ${browser}`), {code: 'U_LAYOUT_BROWSER'}); }
    // A button with the reset may also be a grid or flex container (an icon and a label): measured in Chromium, it lays
    // its children out exactly as a div with the same CSS.
    // A text field (text-like input or textarea) keeps the same box with its default appearance once the author sets
    // its padding and border on every side (measured): only its UA paint differs.
    const textField = box.tag === 'textarea' || (box.tag === 'input' && ['text', 'email', 'search', 'password', 'tel', 'url', 'number', 'date', 'time', 'datetime-local', 'month', 'week', undefined].includes(box.inputType));
    // (Or known from the UA profile: the ua option makes a field's default padding and border known.)
    const authoredEdges = ['left', 'right', 'top', 'bottom'].every(side => (style.$sources?.[`padding-${side}`] || (options.ua && style[`padding-${side}`] !== 'ua')) && (style.$sources?.[`border-${side}`] || (options.ua && style[`border-${side}`] !== 'ua')));
    // A button's box is the same with its default appearance (measured: sizes, padding, border, grid content); its
    // UA padding, border, colors and display are modeled.
    const buttonLike = box.tag === 'button' || (box.tag === 'input' && ['button', 'submit', 'reset'].includes(box.inputType!));
    // A range slider keeps the same box with its default appearance (no padding or border; measured).
    const rangeLike = box.tag === 'input' && box.inputType === 'range';
    // A drop-down and a colour input are boxes of the width the CSS gives them, whatever their look (measured in Chromium,
    // Firefox and WebKit). Not with content-box: WebKit drops a select's padding with some looks.
    const pickerLike = !box.pseudo && (box.tag === 'select' || (box.tag === 'input' && box.inputType === 'color')) && style['box-sizing'] === 'border-box' && style.appearance !== 'base-select';
    if (pickerLike && block && uaEngine !== 'chromium' && uaEngine !== 'firefox' && style['block-size'] !== 'auto'
      && !(/^\d+(?:\.\d+)?px$/.test(String(style['block-size'])) && Number.parseFloat(String(style['block-size'])) >= 18 && ['0', '0px', 'auto'].includes(String(style['min-block-size'])) && style['max-block-size'] === 'none'))
      throw Object.assign(new Error(`${box.label}: WebKit may give it a minimum height of its own (up to 18px) in place of its min-height; set a px height of 18px or more, without min-height and max-height`), { code: 'U_LAYOUT_BROWSER' });
    if (pickerLike && style.$paddingMayDrop) {
      const px = (value: unknown) => /^\d+(?:\.\d+)?px$|^0$/.test(String(value)) ? Number.parseFloat(String(value)) : null;
      const least = (sides: string[]) => { const edges = sides.flatMap(side => [px(style[`padding-${side}`]), px(style[`border-${side}`])]); return edges.includes(null) ? Infinity : edges.reduce<number>((sum, value) => sum + value!, 0); };
      const padded = (sides: string[]) => sides.some(side => px(style[`padding-${side}`]) !== 0), inlineLeast = least(['left', 'right']);
      const holds = (value: unknown) => (px(value) ?? -1) >= inlineLeast;
      const shrinks = available.flexItem?.main === 'inline' && !(style['flex-basis'] === 'auto' || holds(style['flex-basis']));
      if ((block && style['block-size'] !== 'auto' && padded(['top', 'bottom']) && !((px(style['block-size']) ?? -1) >= least(['top', 'bottom']))) || padded(['left', 'right']) && !(holds(style['inline-size']) && (style['max-inline-size'] === 'none' || holds(style['max-inline-size'])) && !shrinks && !(available.flexItem?.main === 'inline' && String(style['flex-shrink']) !== '0')))
        throw Object.assign(new Error(`${box.label}: WebKit takes no padding on a select with an author border or background, and whether this look is valid is not known; set a border with a width, a px width that holds the padding, or padding: 0`), { code: 'U_LAYOUT_BROWSER' });
    }
    // A platform-agnostic profile (ua: 'webkit') does not know a value its platforms disagree on (WebKit's field,
    // textarea and button padding: Linux and macOS differ): a control that keeps it is Unknown, naming both values.
    if (uaResolved && !box.pseudo && (textField || buttonLike || box.tag === 'select')) {
      const part = box.tag === 'textarea' ? 'textarea' : box.tag === 'select' ? 'select' : buttonLike ? 'button' : box.inputType === 'number' ? 'numberField' : 'textField';
      const kept = ['padding', 'border'].find(edge => ['top', 'right', 'bottom', 'left'].some((side, i) => uaResolved[part]?.[edge]?.[i] === 'ua' && style[`${edge}-${side}`] === 'ua'));
      if (kept) {
        const at = (id: string) => uaProfiles[id]?.[part]?.[kept]?.join(' ');
        throw Object.assign(new Error(`${box.label}: its UA ${kept} differs between platforms in ${uaEngine} (Linux ${at(`${uaEngine}-linux`)}, macOS ${at(`${uaEngine}-macos`)}); set its ${kept}, or pass ua: '${uaEngine}-linux' or '${uaEngine}-macos'`), { code: 'U_LAYOUT_BROWSER' });
      }
      // (macOS WebKit's native padding, made unknown in css.ts by an author font-size or appearance.)
      if (uaResolved.nativePadding === true && ['top', 'right', 'bottom', 'left'].some(side => style[`padding-${side}`] === 'ua'))
        throw Object.assign(new Error(`${box.label}: its UA padding in ${uaResolved.name} follows its ${buttonLike ? 'appearance' : 'font-size and appearance'} (it is known at the UA control font and an appearance other than none only); set its padding`), { code: 'U_LAYOUT_BROWSER' });
    }
    if(!box.pseudo && ['button', 'input', 'select', 'textarea'].includes(box.tag) && ((style.appearance!=='none' && !(textField && authoredEdges) && !pickerLike && !buttonLike && !rangeLike) || (style.display!=='block' && !(box.tag === 'button' && ['grid', 'flex'].includes(style.display) && (box.children ?? []).length)))) throw new Error(`Checked ${box.tag === 'button' ? 'buttons' : 'form controls'} require appearance:none, display:block and explicit box-sizing/min-size/padding/border resets`);
    if (!box.pseudo && ['button', 'input', 'select', 'textarea'].includes(box.tag)) {
      const left = [['box-sizing', ['box-sizing']], ['min-width', ['min-inline-size']], ['min-height', ['min-block-size']], ['padding', ['top', 'right', 'bottom', 'left'].map(side => `padding-${side}`)], ['border-width', ['top', 'right', 'bottom', 'left'].map(side => `border-${side}`)]]
        .filter(([, keys]: any) => keys.some((key: string) => style[key] === 'ua')).map(([name]) => name);
      if (left.length) throw new Error(`${box.label}: its ${left.join(', ')} ${left.length > 1 ? 'are' : 'is'} the browser's default for this control, which is not known here; set ${left.length > 1 ? 'them' : 'it'} in CSS`);
    }
    // A fieldset's rendered legend sits in its border: modeled only when the fieldset generates no box.
    // Replaced elements and text fields have intrinsic sizes the model does not compute.
    // Layout shifts from images (Layout Instability, measured): an img without a reserved height gets one when it
    // loads; one whose reserved ratio differs from the file's changes height when it loads.
    if (['img', 'video'].includes(box.tag) && style.$imageUnreserved && emit && !sealedImage(box, style, region, parents)) issue('E_LAYOUT_IMAGE_UNRESERVED', `${box.label} has no reserved height: it shifts the layout when ${style.$imageUnreserved.src} loads; add width="${style.$imageUnreserved.width}" height="${style.$imageUnreserved.height}" (the file's size) or an aspect-ratio`, box, region);
    if (['img', 'video'].includes(box.tag) && style.$imageRatioMismatch && emit) issue('E_LAYOUT_IMAGE_RATIO', `${box.label} reserves the ratio ${style.$imageRatioMismatch.reserved} but ${style.$imageRatioMismatch.src} is ${style.$imageRatioMismatch.natural.width}×${style.$imageRatioMismatch.natural.height}: its height changes when it loads`, box, region);
    if (box.tag === 'img' && !box.pseudo && style.$untrustedImageRatio && ((style['block-size'] === 'auto' && block) || style['inline-size'] === 'auto')) untrustedImageRatio(box, style, region);
    if (box.tag === 'img' && !box.pseudo && style['block-size'] === 'auto' && !ratioOf(style) && block) throw Object.assign(new Error(`${box.label} has no reserved height (no height, aspect-ratio or width/height attributes) and its file's size is not known; it shifts the layout when it loads`), { code: 'U_LAYOUT_IMAGE' });
    // An img may leave its block-size auto when an aspect-ratio (CSS or its width/height attributes) gives it.
    // A text field that is a grid item (not block flow) with an auto width and justify-self normal/stretch is
    // stretched to its area like a block (measured in Chromium: 368px in a 368px column; in block flow it keeps its
    // intrinsic width instead, which is not modeled). Its intrinsic minimum stays Unknown where a track probes it.
    // (A grid's justify-items other than normal/stretch is Unknown for its items, checked with the item's alignment.)
    // (Not a colour input: Firefox does not make it narrower than its default 64px there.)
    const stretchedField = (textField || rangeLike || (pickerLike && box.tag === 'select')) && available.gridItem && !available.blockFlowChild && style['inline-size'] === 'auto'
      && ['auto', 'normal', 'stretch'].includes(String(style['justify-self'] ?? 'auto'));
    // A replaced element or field in a flex row with a px or percentage flex-basis (flex: 1 is 0%; the row's width is
    // definite here, or the row was Unknown before; or auto, with a measured width) and a non-auto min-width: the flex algorithm
    // sizes its main axis from those alone (its intrinsic width is neither its base size nor its automatic minimum).
    const flexSized = (textField || rangeLike || pickerLike) && available.flexItem?.main === 'inline' && available.inline && (/^\d+(?:\.\d+)?(?:px|%)$/.test(String(style['flex-basis'])) || style.$measuredBasis)
      && /^\d+(?:\.\d+)?px$|^0$/.test(String(style['min-inline-size']));
    if(!box.pseudo && ['img', 'input', 'select', 'textarea', 'iframe', 'svg', 'video', 'audio', 'marquee', 'canvas'].includes(box.tag) && (style.display!=='block' || (style['inline-size']==='auto' && !stretchedField && !flexSized) || (block && style['block-size']==='auto' && !(['img', 'video', 'iframe', 'svg'].includes(box.tag) && ratioOf(style))))) throw Object.assign(new Error(`Checked ${box.tag} elements require display:block and an explicit inline-size${block ? ' and block-size' : ''}; intrinsic sizes are not modeled`), style['inline-size'] === 'auto' && isSizedField(box) ? { needs: [{ path: box.path, box: box.label, contract: 'control' }] } : {});
    // A translate moves painted and hit-tested coordinates, which the accessibility and integrity checks use; layout
    // proofs (transitions, no-shift, coordinate contracts) keep it Unknown.
    // A closed popover that author CSS displays keeps the UA [popover] { position: fixed; inset: 0; margin: auto }:
    // it renders as a fixed, centred box over the page, which is not modeled.
    // A closed dialog that author CSS displays: it renders as the UA's position: absolute box over the page.
    if (box.tag === 'dialog' && box.dialogOpen === false && style.display !== 'none') {
      if (!layoutWarnings.some(w => w.code === 'W_LAYOUT_DIALOG_CLOSED_SHOWN' && w.path === box.path))
        layoutWarnings.push({ code: 'W_LAYOUT_DIALOG_CLOSED_SHOWN', severity: 'warning', box: box.label, path: box.path,
          ...(style.$sources?.display ? { css: [{ property: 'display', file: style.$sources.display.file, line: style.$sources.display.line, selector: style.$sources.display.selector }] } : {}),
          message: `${box.label} is a closed dialog, but display: ${style.display} overrides the UA dialog:not([open]) { display: none }, so it shows over the page while closed. Put the display on dialog[open] (or .x[open])`, ...ranges(region) });
      throw Object.assign(new Error(`${box.label} is a closed dialog that renders (author display overrides dialog:not([open]) { display: none }); its UA position: absolute is not modeled`), { code: 'U_LAYOUT_DIALOG', box });
    }
    if (box.popover === true && style.display !== 'none') throw Object.assign(new Error(`${box.label} is a closed popover that renders (author display overrides [popover]:not(:popover-open) { display: none }); its UA position: fixed is not modeled`), { code: 'U_LAYOUT_POPOVER' });
    if (style.$sticky && (!options.accessibility && !options.integrity || !['0', '0px'].includes(style.top) || ['bottom', 'left', 'right'].some(key => style[key] !== 'auto') || !block || !options.viewport.height || (options.hostBlockInset ?? 0) !== 0))
      throw Object.assign(new Error(`${box.label} is position: sticky; only top: 0 under the page scroll (no scrolling or clipping ancestor) is modeled, for the accessibility and integrity checks`), { code: 'U_LAYOUT_CSS' });
    if (style.$fixed && !options.accessibility && !options.integrity) throw Object.assign(new Error(`${box.label} is position: fixed; it is modeled (against the viewport at scroll position 0) for the accessibility and integrity checks only`), { code: 'U_LAYOUT_CSS' });
    if (style.$fixed && (!options.viewport.height || (options.hostInset ?? 0) !== 0 || (options.hostBlockInset ?? 0) !== 0)) throw Object.assign(new Error(`${box.label} is position: fixed; the viewport needs a height range and the component must start at the viewport origin`), { code: 'U_LAYOUT_CSS' });
    if (/^(?:rotate|linear)-any\(/.test(String(style.transform)) && (!options.accessibility || options.integrity)) throw Object.assign(new Error(`transform ${style.transform}: an arbitrary rotation is modeled for the accessibility checks only (not integrity, whose overflow it changes)`), { code: 'U_LAYOUT_CSS' });
    if (style.transform !== 'none' && !options.accessibility && !options.integrity) throw Object.assign(new Error(`transform ${style.transform} moves the painted box; it is modeled for the accessibility and integrity checks only`), { code: 'U_LAYOUT_CSS' });
    // float on a grid or flex item does nothing (CSS Flexbox §3, Grid §3: the item is blockified, float ignored;
    // measured: the rectangles are the same without it): it is also reported as inert, which says why. The checked
    // layout forbids float everywhere (E_LAYOUT_FLOAT, a policy), so that stays.
    if (['left', 'right', 'inline-start', 'inline-end'].includes(style.float) && parentStyle && ['grid', 'inline-grid', 'flex', 'inline-flex'].includes(String(parentStyle.display)) && !parentStyle.$blockFlow) {
      if (!layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === box.path && w.properties.includes('float')))
        layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: box.label, path: box.path, properties: ['float'], ...(style.$sources?.float ? { css: [{ property: 'float', file: style.$sources.float.file, line: style.$sources.float.line, selector: style.$sources.float.selector }] } : {}),
          message: `${box.label}: float: ${style.float} has no effect (its parent is display: ${parentStyle.display}, whose items do not float). Use justify-self, margin-left: auto or order to move it`, ...ranges(region) });
    }
    if (['left', 'right', 'inline-start', 'inline-end'].includes(style.float)) { issue('E_LAYOUT_FLOAT', 'float is forbidden in checked layout', box, region); return false; }
    if (style.float !== 'none') throw new Error('Unsupported float value');
    if (style.display === 'contents') throw new Error('display: contents on the analyzed root or with text needs its parent box and anonymous items');
    if (!['block', 'grid', 'flex'].includes(style.display)) throw new Error(`Unsupported display: ${style.display}`);
    // text-wrap: balance / pretty re-break wrapping text; the measured line profile assumes greedy breaking.
    // Checklist E3: balance only balances short text (measured: Chromium and Firefox up to 6 lines, WebKit longer). Dynamic text (the adapters'
    // … for an expression) with no length bound can grow past that and stop balancing.
    if (style['text-wrap-style'] === 'balance' && !['nowrap', 'pre'].includes(style['white-space']) && String(box.textContent ?? box.text ?? '').includes('…') && box.authored?.maxLength === undefined && !layoutWarnings.some(w => w.code === 'W_LAYOUT_BALANCE_LINES' && w.path === box.path))
      layoutWarnings.push({ code: 'W_LAYOUT_BALANCE_LINES', severity: 'warning', box: box.label, path: box.path, css: style.$sources?.['text-wrap-style'] ? [{ property: 'text-wrap', file: style.$sources['text-wrap-style'].file, line: style.$sources['text-wrap-style'].line, selector: style.$sources['text-wrap-style'].selector }] : undefined,
        message: `${box.label} balances dynamic text (text-wrap: balance) with no length bound: Chromium and Firefox balance only up to 6 lines (WebKit longer), so a long value stops being balanced there. Bound its length (max-length in data-veriss), or use text-wrap: pretty` });
    if (['balance', 'pretty'].includes(style['text-wrap-style']) && (box.text || box.inline?.length) && !['nowrap', 'pre'].includes(style['white-space'])) throw Object.assign(new Error(`${box.label} has text-wrap: ${style['text-wrap-style']}, which changes where its text wraps (the line profile assumes greedy breaking); keep it on one line or drop it`), { code: 'U_LAYOUT_CSS' });
    if (['grid', 'flex'].includes(style.display) && box.text) throw new Error('Wrap text in an explicit leaf; anonymous grid/flex text items need a layout adapter');
    // Main-axis auto margins of flex items absorb free space (resolved by the flex line).
    // A grid item may also have px margins: its grid area less the margins is what it is laid out in (margins of grid
    // and flex items never collapse).
    // A negative px margin on a flex row item's main axis (an overlapping avatar stack): its outer size shrinks by it.
    // An absolutely positioned (or fixed) box: px margins, negative too, offset it from an inset (absoluteOrigin) and
    // shrink an auto size between both insets (measured in Chromium, Firefox and WebKit). auto and % margins, and margins
    // on an axis at its static position or of a shrink-to-fit width, are not modeled.
    if (style.position === 'absolute') {
      const auto = (side: string) => [undefined, 'auto'].includes(style[side]);
      const what = style.$fixed ? 'position: fixed' : 'position: absolute';
      for (const [keys, staticAxis, shrunk] of [[['margin-left', 'margin-right'], style.$staticInline || (auto('left') && auto('right')), style.$shrinkToFit], [['margin-top', 'margin-bottom'], style.$staticBlock || (auto('top') && auto('bottom')), false]]) {
        for (const key of keys) {
          const value = String(style[key] ?? '0');
          if (['0', '0px'].includes(value) || (!block && keys[0] === 'margin-top')) continue;
          if (!absoluteMarginText(value)) throw new Error(`${box.label} is ${what} with ${key}: ${value}; only px margins are modeled on an absolutely positioned box (auto and percentage margins are not)`);
          if (staticAxis) throw new Error(`${box.label} is ${what} with ${key}: ${value} on an axis with both insets auto (its static position); a margin there is not modeled`);
          if (shrunk) throw new Error(`${box.label} is ${what} with ${key}: ${value} and a shrink-to-fit width; a margin there is not modeled`);
        }
      }
    }
    // Checklist I25: a block-level box in block flow may have a negative px inline margin (pulled out into the padding):
    // with an auto width it is the containing block's width less both margins; with a px or % width (of the containing
    // block) it is over-constrained and placed by its start margin; an intrinsic keyword has been resolved to px or to
    // min/max clamps of an auto width by now (measured in Chromium, Firefox and WebKit). Beside an auto margin it is not
    // modeled, nor on an inline-level box alone on its line (I22) or a table, which do not fill the containing block.
    // (A fixed table is laid out as a grid by now: the element is what tells it apart.)
    const negativeInline = (key: string) => available.blockFlowChild && !available.flexItem && !style.$inlineLevel && box.tag !== 'table' && ['block', 'grid', 'flex'].includes(style.display) && /^-\d+(?:\.\d+)?px$/.test(String(style[key])) && /^(?:auto|\d+(?:\.\d+)?(?:px|%))$/.test(String(style['inline-size'])) && !['margin-left', 'margin-right'].some(side => style[side] === 'auto');
    // (A grid item's negative inline margin: the grid layout keeps the cases it does not model Unknown.)
    const marginOk = (key: string, axis: string) => style.position === 'absolute' || (axis === 'inline' && negativeInline(key)) || (axis === 'inline' && available.gridItem && !available.flexItem && !available.blockFlowChild && /^-\d+(?:\.\d+)?px$/.test(String(style[key]))) || (available.flexItem?.main === 'inline' && axis === 'inline' && /^-\d+(?:\.\d+)?px$/.test(String(style[key]))) || style[key] === '0' || (style[key] === 'auto' && available.flexItem?.main === axis) || ((available.gridItem || available.flexItem) && /^\d+(?:\.\d+)?px$/.test(String(style[key]))) || (available.gridItem && axis === 'inline' && style[key] === 'auto' && available.autoMargins);
    // px margins on items of a row flex container are modeled (layoutFlex adds them to the outer sizes); a column's not.
    // px margins on flex items are modeled (layoutFlex adds them to the outer sizes on both axes).
    if (['margin-left', 'margin-right'].some(key => !marginOk(key, 'inline'))) throw new Error(available.flexItem && ['margin-left', 'margin-right'].some(key => style[key] === 'auto') ? 'Cross-axis auto margins of a flex item are outside the subset' : 'Only known zero inline margins are supported');
    if (block && ['margin-top', 'margin-bottom'].some(key => !marginOk(key, 'block'))) throw new Error(available.flexItem && ['margin-top', 'margin-bottom'].some(key => style[key] === 'auto') ? 'Cross-axis auto margins of a flex item are outside the subset' : 'Reset native block margins explicitly before block checking');
    if (!['static', 'relative', 'absolute'].includes(style.position) || style['writing-mode'] !== 'horizontal-tb' || !['ltr', 'rtl'].includes(style.direction)) throw new Error('Only static/relative/local-absolute horizontal-tb boxes are supported');
    // rtl scroll containers put the scrollbar on the left; the container's own box and content width do not change,
    // and positions inside a scroll container are withheld anyway, so nothing depends on the side.
    // Relative offsets (checklist D1) in px move the box and its contents (resolvedOrigin); a percentage needs the
    // containing block's size, which is not modeled here.
    if (style.position === 'relative' && ['left','right','top','bottom'].some(key=>!['auto'].includes(style[key]) && !/^-?(?:\d+(?:\.\d+)?|\.\d+)px$|^0$/.test(String(style[key])))) throw new Error('Relative positioning offsets other than px are not modeled');
    // In an rtl box the children are placed from its inline end, mirrored: an inline offset there is not modeled yet.
    if (style.position === 'relative' && style.direction === 'rtl' && ['left','right'].some(key=>!['auto','0','0px'].includes(String(style[key])))) throw new Error('A relative inline offset in an rtl box is not modeled');
    // An absolute box with an auto height is as tall as its content; a min or max height on top of that is not applied
    // to a content height here (Unknown).
    if (style.position === 'absolute' && (!block || style['inline-size']==='auto' || style['grid-column']!=='auto' || style['grid-row']!=='auto')) throw new Error('Absolute boxes require both explicit sizes, both-axis analysis and auto Grid placement');
    if (!['border-box', 'content-box'].includes(style['box-sizing'])) throw new Error('Unsupported box-sizing');
    if (!['normal', 'inline-size', 'size'].includes(style['container-type'])) throw new Error('Unsupported container-type');
    if (style['container-name'] !== 'none' && !style['container-name'].split(/\s+/).every((name: string) => /^[a-zA-Z_][\w-]*$/.test(name) && !['and', 'or', 'not', 'none', 'default', 'inherit', 'initial', 'unset', 'revert', 'revert-layer'].includes(name.toLowerCase()))) throw new Error('Unsupported container-name');
    for (const axis of ['inline', 'block']) {
      const key = axis === 'inline' ? 'x' : 'y', policy = box.contract?.[axis === 'inline' ? 'overflow' : 'overflowBlock'] ?? 'fit';
      if (!['visible', 'hidden', 'clip', 'auto', 'scroll'].includes(style[`overflow-${key}`])) throw new Error('Unsupported overflow value');
      if (axis === 'block' && !block) continue;
      if (emit) {
        const value = style[`overflow-${key}`];
        if ((policy === 'scroll' && !['auto', 'scroll'].includes(value)) || (policy === 'clip' && !['clip', 'hidden'].includes(value)) || (policy === 'visible' && value !== 'visible')) issue('E_LAYOUT_OVERFLOW_POLICY', `Requested ${policy} policy disagrees with computed overflow-${key}: ${value}`, box, region, axis);
        policies.push({ box: box.label, path: box.path, axis, overflow: policy, ...ranges(region) });
      }
    }
    if (!['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces'].includes(style['white-space']) || !['normal', 'anywhere', 'break-word'].includes(style['overflow-wrap'])) throw new Error('Unsupported text wrapping value');
    const nowrap = ['nowrap', 'pre'].includes(style['white-space']), wrap = box.contract?.wrap;
    // word-break: break-all (kept by css.ts where the text can wrap) moves the line breaks inside words: the text's lines
    // are known only where they were measured with it (a font contract with wordBreak); assumed sizes are not.
    if (style['word-break'] === 'break-all' && !nowrap && (box.text || (box.inline ?? []).length) && !box.pseudo) {
      const metrics = box.contract?.textMetrics;
      if (metrics?.kind !== 'lines' || metrics.wordBreak !== 'break-all') throw Object.assign(new Error(`${box.label}: word-break: break-all moves its line breaks inside words; its text is known only measured with it (font files, measured with word-break: break-all)`), { code: 'U_LAYOUT_TEXT_METRICS' });
    }
    // line-break: strict (kept by css.ts where the text can wrap, and inherited) breaks as auto does unless the text has
    // a character it breaks differently (strictLineBreakIssue); an inline element under strict is checked in inlineContent.
    if (style['line-break'] === 'strict' && (box.text || (box.inline ?? []).length)) strictTextCheck(box);
    if (style['text-autospace'] !== undefined && (box.text || (box.inline ?? []).length)) autospaceTextCheck(box, style.$lang);
    if (box.contract?.textMetrics?.wordBreak === 'break-all' && style['word-break'] !== 'break-all') throw Object.assign(new Error(`${box.label}: its text was measured with word-break: break-all, but its CSS word-break is ${style['word-break'] ?? 'normal'}`), { code: 'U_LAYOUT_TEXT_METRICS' });
    if (emit && ((wrap === 'anywhere' && (nowrap || style['overflow-wrap'] !== 'anywhere')) || (wrap === 'normal' && nowrap) || (wrap === 'nowrap' && !nowrap))) issue('E_LAYOUT_WRAP', `Requested ${wrap} wrapping disagrees with CSS`, box, region);
    for (const axis of ['inline', 'block']) {
      if (axis === 'block' && !block) {
        if (style['block-size'] !== 'auto' || style['grid-template-rows'] !== 'none') throw new Error('Enable block checking for explicit block sizes or row tracks');
        continue;
      }
      // max-inline-size in px clamps the preferred width (CSS 2 §10.4: max(min, min(preferred, max))); flex items and
      // other max sizes are not modeled.
      // max-block-size in px: it caps an explicit or stretched height, and a leaf's content height; an auto-height
      // container with children is modeled only in block flow (flowClamp); a flex item, grid or flex container is not.
      // A vh max-height on an auto height is checked once the height is known (finish): where the height never exceeds
      // it, the clamp does nothing; where it may, Unknown.
      const vhLater = axis === 'block' && block && style['block-size'] === 'auto' && (/^\d+(?:\.\d+)?vh$/.test(String(style['max-block-size'])) || style.position === 'absolute');
      // A block container in block flow with an auto height and children: its rows stay at the top and its height is
      // min(content, max-height) (flowClamp, applied where its rows are laid out).
      const flowClamp = axis === 'block' && style['block-size'] === 'auto' && !available.flexItem && style.display === 'block' && !box.text && ['normal', 'start', 'flex-start'].includes(String(style['align-content'] ?? 'normal'));
      if (axis === 'block' && !vhLater && style['max-block-size'] !== 'none' && !(/^\d+(?:\.\d+)?px$/.test(style['max-block-size']) && !available.flexItem && style.display !== 'table' && (style['block-size'] !== 'auto' || !(box.children ?? []).length || flowClamp || (available.block && available.alignBlock === undefined && !available.root)))) throw new Error('CSS max size clamping is not modeled');
      if (style[`max-${axis}-size`] !== 'none' && axis === 'inline' && !available.flexItem?.maxNeverCaps && !( (/^\d+(?:\.\d+)?px$/.test(style['max-inline-size']) || (!/px$/.test(style['max-inline-size']) && available.inline && !available.flexItem)) && (!available.flexItem || available.flexItem.main === 'inline') && style.display !== 'table')) throw new Error('CSS max size clamping is not modeled');
      if (axis === 'inline') {
        if (style['min-inline-size'] !== 'auto') px(style['min-inline-size']);
      // A column flex item's minimum is resolved by the flex line (its track is never smaller).
      // min-block-size raises a leaf's content height, an explicit or stretched height, and a block-flow container
      // whose content stays at the top, also as an item of a flex row (its line's cross size takes the raised height).
      // Grid and flex containers (it stretches their rows or line) and other flex items are not modeled.
      } else if (!['auto', '0', '0px'].includes(style['min-block-size']) && !available.flexBlockMinimum) {
        const leaf = !(box.children ?? []).length && !['grid', 'inline-grid', 'flex', 'inline-flex', 'table'].includes(style.display);
        const blockFlow = ['block', 'list-item'].includes(style.display) && ['normal', 'start', 'flex-start'].includes(String(style['align-content']));
        const stretched = available.block && available.alignBlock === undefined && !available.root;
        // A stretched item of a single-line flex row whose height is a px length: the line's cross size is that height
        // (whatever the items' minimums), and the item's height is the larger of it and its minimum, as for a grid item.
        const parentFlex = parentStyle;
        const fixedLine = available.flexItem?.main === 'inline' && !!parentFlex && String(parentFlex['flex-wrap']) === 'nowrap' && /^\d+(?:\.\d+)?px$/.test(String(parentFlex['block-size']))
          && ['auto', '0', '0px'].includes(String(parentFlex['min-block-size'])) && String(parentFlex['max-block-size']) === 'none';
        // (A flex row of indefinite height: the line is the tallest item's hypothetical size, each raised to its px
        // minimum, so a stretched item is never below its minimum; and its content is measured before the raise.)
        const measuredLine = available.flexItem?.main === 'inline' && /^\d+(?:\.\d+)?px$/.test(String(style['min-block-size'])) && (available.$crossMeasure || stretched || available.$minNatural || available.$minRaised) && !!parentFlex && String(parentFlex['block-size']) === 'auto' && ['auto', '0', '0px'].includes(String(parentFlex['min-block-size'])) && String(parentFlex['max-block-size']) === 'none';
        if (!measuredLine && !available.$minNatural && !available.$minRaised && !(stretched && (!available.flexItem || fixedLine) && !['table'].includes(style.display)) && ((available.flexItem && !(available.flexItem.main === 'inline' && (leaf || blockFlow))) || !(leaf || blockFlow || (style['block-size'] !== 'auto' && !['flex', 'inline-flex', 'table'].includes(style.display))))) throw new Error('CSS min-block-size clamping is not modeled here (a grid or flex container, or a flex item)');
      }
    }
    // Flex containers and items validate their alignment in the flex model.
    // (align-items does nothing on a block container: reported as inert, not Unknown.)
    // Grid items align in their area's block axis by align-self (align-items of the grid): start, center and end are
    // modeled (gridAlign); baseline is not.
    const gridSelf = ['normal', 'stretch', 'start', 'end', 'center', 'flex-start', 'flex-end', 'self-start', 'self-end'];
    if (block && ((style.display !== 'flex' && !['block', 'list-item'].includes(style.display) && !(style.display === 'grid' ? gridSelf : ['normal', 'stretch']).includes(style['align-items'])) || (!available.flexItem && !available.blockFlowChild && !(available.gridItem ? ['auto', ...gridSelf] : ['auto', 'normal', 'stretch']).includes(style['align-self'])) || (style.display !== 'flex' && !['normal', 'stretch', 'start', ...(style.display === 'grid' ? ['center', 'end'] : []), ...(style.display === 'block' && !box.text && !box.inline?.length ? ['center', 'end', 'flex-end', 'flex-start', 'space-between', 'space-around', 'space-evenly'] : [])].includes(style['align-content'])))) throw new Error('Only stretch items and normal/stretch/start (grid: center/end) content alignment are supported');
    return true;
  }

  function flex(region: Region, available: Expression, definitions: TrackDefinition[], gap: Expression, bases: Expression[], stretchAuto: boolean) {
    // Content-sized columns (Grid §12.5–12.7): each starts at its base; the free space (with fr tracks at their
    // minimum) is shared equally among them up to their growth limits (freezing each at its limit); fr tracks then
    // take what is left, or, without fr tracks, auto tracks stretch into it equally.
    if (definitions.some((t: TrackDefinition) => t.content)) {
      if (definitions.some((t: TrackDefinition) => t.autoTable || t.auto)) throw new Error('Content-sized columns with automatic table or auto row tracks are not modeled');
      const content = definitions.map((t: TrackDefinition, i: number) => t.content ? i : -1).filter((i: number) => i >= 0);
      const frBase = (t: TrackDefinition, i: number) => t.min !== undefined ? scalar(t.min) : t.autoMin ? bases[i] : scalar(0);
      const fixedTotal = definitions.reduce((acc: Expression, t: any, i: number) => t.content ? sum(acc, scalar(t.content.base)) : t.weight ? sum(acc, frBase(t, i)) : sum(acc, bases[i]), gap);
      const free0 = diff(available, fixedTotal);
      const out: { region: Region; values: Expression[]; required: Expression }[] = [];
      const finish = (r: Region, growth: any) => {
        const values = definitions.map((t: { content?: { base: Rational; limit: Rational; stretch: boolean }; weight?: Rational; min?: Rational }, i: number) => t.content ? sum(scalar(t.content.base), growth[i] ?? scalar(0)) : bases[i]);
        if (definitions.some((t: { content?: { base: Rational; limit: Rational; stretch: boolean }; weight?: Rational; min?: Rational }) => t.weight)) {
          // fr tracks share what is left (the content tracks now fixed at their sizes).
          for (const piece of flex(r, available, definitions.map((t: { content?: { base: Rational; limit: Rational; stretch: boolean }; weight?: Rational; min?: Rational }) => t.content ? { fixed: true } : t), gap, values, false)) out.push({ ...piece, required: fixedTotal });
          return;
        }
        const stretching = content.filter((i: number) => definitions[i].content.stretch);
        if (!stretching.length) { out.push({ region: r, values, required: fixedTotal }); return; }
        const used = sum(gap, values.reduce((acc: Expression, v: Expression) => sum(acc, v), scalar(0)));
        for (const piece of clamp(r, diff(available, used))) out.push({ region: piece.region, values: values.map((v: Expression, i: number) => stretching.includes(i) ? sum(v, times(piece.value, div(one, q(String(stretching.length))))) : v), required: fixedTotal });
      };
      const grow = (r: Region, frozen: Set<number>, depth: number) => {
        if (depth > content.length + 1) throw new Error('Content-sized column resolution did not converge');
        const active = content.filter((i: number) => !frozen.has(i));
        const room = (i: number) => sub(definitions[i].content.limit, definitions[i].content.base);
        if (!active.length) { finish(r, Object.fromEntries(content.map((i: number) => [i, scalar(room(i))]))); return; }
        const rest = [...frozen].reduce((acc, i) => diff(acc, scalar(room(i))), free0);
        const share = times(rest, div(one, q(String(active.length))));
        const smallest = active.reduce((m: Rational, i: number) => cmp(room(i), m) < 0 ? room(i) : m, room(active[0]));
        const split = partition(r, diff(share, scalar(smallest)), '>=');
        for (const x of split.yes) grow(x, new Set([...frozen, ...active.filter((i: number) => cmp(room(i), smallest) === 0)]), depth + 1);
        for (const x of split.no) finish(x, Object.fromEntries([...content.map((i: number) => [i, frozen.has(i) ? scalar(room(i)) : share])]));
      };
      // No free space: every track at its base (the tracks overflow, or fit exactly).
      const p = partition(region, free0, '>=');
      for (const r of p.no) finish(r, {});
      for (const r of p.yes) grow(r, new Set(), 0);
      return out;
    }
    // Automatic table columns (CSS 2 / Chromium auto table layout): below the summed minima every column keeps its
    // minimum (the table overflows); between minima and maxima each grows from its minimum by its share of
    // (max − min); above the maxima the width is shared in proportion to the maxima.
    // With px columns (measured): (1) below every minimum all stay at their minimum; (2) the px columns grow from
    // their content minimum toward px in proportion to (px − min); (3) then the auto columns from min toward max in
    // proportion to (max − min); (4) beyond, the auto columns share the rest in proportion to their max.
    // In (3) WebKit may share the room in another way (autoSharesDiffer).
    const shareDiffers = uaEngine !== 'chromium' && autoSharesDiffer(definitions.flatMap((t: TrackDefinition) => t.autoTable ? [t.autoTable] : []))
      ? { unknown: 'Automatic table: where it is narrower than its columns’ max-content widths, WebKit shares the room between them in another way than Chromium and Firefox' } : {};
    if (definitions.some((t: TrackDefinition) => t.autoTable?.percent)) {
      if (!definitions.every((t: TrackDefinition) => t.autoTable)) throw new Error('Automatic table columns do not mix with other tracks');
      // Percentage columns: the width distribution of auto-table.ts, piece by piece of the assignable width S.
      const S = diff(available, gap);
      const columns = definitions.map((t: TrackDefinition) => ({ min: t.autoTable.min, max: t.autoTable.max, ...(t.autoTable.fixed ? { fixed: t.autoTable.max } : {}), ...(t.autoTable.percent ? { percent: t.autoTable.percent } : {}) }));
      const required = sum(scalar(columns.map((c: any) => c.min).reduce(add, zero)), gap), out = [];
      for (const piece of autoTableColumns(columns)) {
        let r: any = region;
        if (r && piece.from) r = clip(r, diff(S, scalar(piece.from)));
        if (r && piece.to) r = clip(r, diff(scalar(piece.to), S), true);
        if (!r) continue;
        if (piece.unknown) out.push({ region: r, values: columns.map((c: TrackDefinition) => scalar(c.min!)), required, unknown: `Automatic table with percentage columns: ${piece.unknown}` });
        else out.push({ region: r, values: piece.values!.map(v => sum(times(S, v.a), scalar(v.b))), required, ...(piece.shared ? shareDiffers : {}) });
      }
      return out;
    }
    if (definitions.some((t: TrackDefinition) => t.autoTable)) {
      if (!definitions.every((t: TrackDefinition) => t.autoTable)) throw new Error('Automatic table columns do not mix with other tracks');
      const mins = definitions.map((t: TrackDefinition) => t.autoTable.min), tops = definitions.map((t: TrackDefinition) => t.autoTable.max), fixed = definitions.map((t: TrackDefinition) => Boolean(t.autoTable.fixed));
      const S = diff(available, gap), total = (list: Rational[]) => list.reduce(add, zero);
      const A = total(mins), B = total(definitions.map((t: TrackDefinition, i: number) => fixed[i] ? tops[i] : mins[i])), C = total(tops);
      const autoMax = total(tops.filter((_: Rational, i: number) => !fixed[i])), autoCount = fixed.filter((f: boolean) => !f).length;
      const out = [], within = (lo: Rational, hi: Rational) => { const above = region && clip(region, diff(S, scalar(lo))); return above && clip(above, diff(scalar(hi), S), true); };
      const under = clip(region, diff(scalar(A), S), true);
      if (under) out.push({ region: under, values: mins.map(scalar), required: sum(scalar(A), gap) });
      const phase = (lo: Rational, hi: Rational, grows: any) => { const spread = sub(hi, lo); if (cmp(spread, zero) <= 0) return; const r = within(lo, hi); if (!r) return;
        out.push({ region: r, values: definitions.map((t: TrackDefinition, i: number) => grows(i) ? sum(scalar(mins[i]), times(diff(S, scalar(lo)), div(sub(tops[i], mins[i]), spread))) : scalar(fixed[i] && lo === B ? tops[i] : mins[i])), required: gap }); };
      phase(A, B, (i: any) => fixed[i]);
      // Phase 3: px columns at px, auto columns grow.
      { const spread = sub(C, B), r = cmp(spread, zero) > 0 ? within(B, C) : null; if (r) out.push({ region: r, values: definitions.map((t: TrackDefinition, i: number) => fixed[i] ? scalar(tops[i]) : sum(scalar(mins[i]), times(diff(S, scalar(B)), div(sub(tops[i], mins[i]), spread)))), required: gap, ...shareDiffers }); }
      const over = clip(region, diff(S, scalar(C)));
      if (over) out.push({ region: over, values: definitions.map((t: TrackDefinition, i: number) => fixed[i] ? scalar(tops[i]) : sum(scalar(tops[i]), times(diff(S, scalar(C)), cmp(autoMax, zero) > 0 ? div(tops[i], autoMax) : div(one, q(autoCount))))), required: gap });
      return out;
    }
    // minmax(L, fr) tracks (css-grid-1 §12.7.1, find the size of an fr): each flexible track takes its share of the
    // free space unless that is below its minimum L; such tracks are frozen at L and the rest is shared again. Each
    // round is a region split by "share ≥ L". A capped minimum (min(L, 100%)) is the container width below L.
    if (definitions.some((t: TrackDefinition) => t.min !== undefined || t.autoMin)) {
      // (Auto tracks keep their measured base: the fr tracks take all the free space, none is left to stretch them.)
      if (definitions.some((t: TrackDefinition) => t.autoTable) || (definitions.some((t: TrackDefinition) => t.auto) && definitions.some((t: TrackDefinition) => t.min !== undefined))) throw new Error('minmax(px, fr) tracks with auto tracks are not modeled');
      const fixedTotal = sum(definitions.reduce((acc: Expression, t: any, i: any) => t.weight ? acc : sum(acc, bases[i]), scalar(0)), gap);
      const out: any[] = [];
      let pieces = [{ region, mins: definitions.map((t: TrackDefinition, i: number) => t.min !== undefined ? scalar(t.min) : t.autoMin ? bases[i] : t.weight ? scalar(0) : null) }];
      for (const L of [...new Set(definitions.filter((t: TrackDefinition) => t.minCap).map((t: TrackDefinition) => exact(t.min!)))]) pieces = pieces.flatMap(piece => {
        const split = partition(piece.region, diff(available, scalar(q(L))), '>=');
        return [...split.yes.map(r => ({ region: r, mins: piece.mins })), ...split.no.map(r => ({ region: r, mins: piece.mins.map((m: any, i: number) => definitions[i].minCap && exact(definitions[i].min!) === L ? available : m) }))];
      });
      const resolve = (r: Region, mins: any, frozen: Set<number>, depth: number) => {
        if (depth > definitions.length + 1) throw new Error('Grid fr resolution did not converge');
        const active = definitions.map((t: TrackDefinition, i: number) => t.weight && !frozen.has(i) ? i : -1).filter((i: any) => i >= 0);
        const weights = active.map((i: any) => definitions[i].weight!).reduce(add, zero), denominator = cmp(weights!, one) < 0 ? one : weights;
        const free = diff(diff(available, fixedTotal), [...frozen].reduce((acc, i) => sum(acc, mins[i]), scalar(0)));
        const share = (i: any) => times(free, div(definitions[i].weight!, denominator!));
        let cells = [{ region: r, violators: [] }];
        for (const i of active) cells = cells.flatMap((cell: any) => { const p = partition(cell.region, diff(share(i), mins[i]), '>='); return [...p.yes.map(x => ({ region: x, violators: cell.violators })), ...p.no.map(x => ({ region: x, violators: [...cell.violators, i] }))]; });
        for (const cell of cells) {
          if (cell.violators.length) { resolve(cell.region, mins, new Set([...frozen, ...cell.violators]), depth + 1); continue; }
          const values = definitions.map((t: TrackDefinition, i: number) => !t.weight ? bases[i] : frozen.has(i) ? mins[i] : share(i));
          out.push({ region: cell.region, values, required: sum(fixedTotal, definitions.reduce((acc: Expression, t: any, i: any) => t.weight ? sum(acc, mins[i]) : acc, scalar(0))) });
        }
      };
      for (const piece of pieces) resolve(piece.region, piece.mins, new Set(), 0);
      return out;
    }
    const overhead = sum(total(bases), gap);
    return clamp(region, diff(available, overhead)).map(({ region, value: free }) => {
      const weights = definitions.filter((t: { auto?: boolean; fixed?: Rational | boolean; weight?: Rational }) => t.weight).map(t => t.weight!).reduce(add, zero);
      const denominator = cmp(weights, one) < 0 ? one : weights;
      const automatic = definitions.filter((t: { auto?: boolean; fixed?: Rational | boolean; weight?: Rational }) => t.auto).length;
      const allocatedFraction = div(weights, denominator);
      const remaining = times(free, sub(one, allocatedFraction));
      const values = definitions.map((track: { auto?: boolean; fixed?: Rational | boolean; weight?: Rational }, index: number) => track.weight ? times(free, div(track.weight, denominator)) :
        track.auto && stretchAuto ? sum(bases[index], times(remaining, div(one, q(automatic)))) : bases[index]);
      return { region, values, required: overhead };
    });
  }
  // One flex line (css-flexbox-1 §9.7) as a finite case split. Items carry
  // affine outer `base`/`minimum` sizes. The region is split by the sign of
  // the free space (grow or shrink mode) and, every round, by "target ≥
  // minimum" for each unfrozen item; violators freeze at their minimum and the
  // rest is redistributed. Frozen items never thaw, so it ends within
  // items+1 rounds. Returns outer sizes and the remaining free space.
  function resolveFlexLine(region: Region, available: Expression, lineItems: LineItem[], gap: Expression) {
    // A constant maximum below the constant minimum: the min wins (CSS 2.1 §10.4), so the effective maximum is the
    // minimum. Step 4d–e then clamps (and freezes) a target above the max at the min, not at the max.
    const items = lineItems.map((item: LineItem) => item.maximum && constantLess(item.maximum, item.minimum) ? { ...item, maximum: item.minimum } : item);
    // The hypothetical main size: the base clamped by the maximum, then the minimum (min wins over max).
    // (baseAboveMaximum: an affine percentage base already checked to exceed its constant maximum.)
    const capped = (item: LineItem) => item.maximum && (item.baseAboveMaximum || constantLess(item.maximum, item.base)) ? item.maximum : item.base;
    // (baseAtLeastMinimum: an affine base already checked to be at least the minimum, a percentage flex-basis.)
    const hypothetical = items.map((item: LineItem) => item.baseBelowMinimum ? item.minimum : (item.minimum === item.base || item.baseAtLeastMinimum) && (!item.maximum || (item.percentItem && !item.baseAboveMaximum)) ? item.base : maximumConstant(capped(item), item.minimum));
    const sumHypothetical = sum(total(hypothetical), gap);
    const modes = partition(region, diff(available, sumHypothetical), '>');
    const results = [];
    for (const [mode, regions] of [['grow', modes.yes], ['shrink', modes.no]]) for (const start of regions) {
      // Initially frozen (§9.7 step 2): zero factor; in shrink mode also an item whose base is below its minimum.
      const frozen = new Map();
      items.forEach((item: LineItem, index: number) => {
        const factor = mode === 'grow' ? item.grow : item.shrink;
        // Content-sized items cannot shrink below their base (= their minimum). With
        // only minimum violations the result does not depend on the freezing order.
        if (cmp(factor, zero) === 0 || (mode === 'shrink' && (item.content || item.baseBelowMinimum || (item.minimum !== item.base && !item.baseAtLeastMinimum && !item.baseBelowMinimum && constantLess(item.base, item.minimum)))) || (mode === 'grow' && item.maximum && (item.baseAboveMaximum || constantLess(item.maximum, item.base)))) frozen.set(index, hypothetical[index]);
      });
      let states = [{ region: start, frozen }];
      for (let round = 0; states.length && round <= items.length; round++) {
        const next = [];
        for (const state of states) {
          const unfrozen = items.map((_: any, index: number) => index).filter((index: any) => !state.frozen.has(index));
          const used = items.map((item: LineItem, index: number) => state.frozen.get(index) ?? item.base);
          const free = diff(available, sum(total(used), gap));
          // Shrink mode where the free space is exactly 0 (the line fits as it is): nothing shrinks, every item keeps its
          // size (§9.7 distributes no space), whatever its shrink weight or minimum.
          // (Not with a maximum or a base below the minimum among the unfrozen items: those are clamped first.)
          if (mode === 'shrink' && unfrozen.every((index: any) => !items[index].maximum && !items[index].baseBelowMinimum && !items[index].content) && !clip(state.region as any, times(free, minusOne), true)) { results.push({ region: state.region, values: used, free, mode }); continue; }
          const factors = unfrozen.map((index: any) => mode === 'grow' ? items[index].grow : items[index].shrink);
          const factorSum = factors.reduce(add, zero);
          // §9.7 step 4b scales by the initial free space when factors sum below 1; only the first round without freezing is modeled.
          const mayFreeze = unfrozen.some((index: any) => !items[index].content && (items[index].baseBelowMinimum || (!items[index].baseAtLeastMinimum && constantLess(items[index].base, items[index].minimum))));
          const shrinks = mode === 'shrink' && unfrozen.some((index: any) => cmp(items[index].shrink, zero) > 0 && (items[index].percentItem || items[index].innerBase === undefined || cmp(items[index].innerBase, zero) > 0));
          if (unfrozen.length && cmp(factorSum, one) < 0 && (round > 0 || (mode === 'grow' && mayFreeze) || shrinks)) throw flexUnknown('Flex factors summing below 1 with freezing or shrinking are outside the subset');
          let targets;
          if (mode === 'grow') targets = items.map((item: LineItem, index: number) => state.frozen.has(index) ? used[index] : sum(item.base, times(free, div(item.grow, cmp(factorSum, one) < 0 ? one : factorSum))));
          else {
            // Shrinking is proportional to the scaled factor shrink × inner base size.
            const automatic = unfrozen.find((index) => items[index].automaticBelowBase);
            if (automatic !== undefined) throw flexUnknown(`An item whose automatic minimum depends on its content would shrink${items[automatic].minimumUnknown ? ` (${items[automatic].minimumUnknown})` : ''}; set an explicit minimum or flex-shrink: 0`);
            // Percentage bases: their inner sizes are affine, so the weights are constant only when every shrinking
            // item's inner size is a share of the same content width (shrink × share); any other mix is Unknown.
            // Inner sizes P·W − e that are all P times the same W − r (one r = e / P, as with the same edges on equal
            // shares) are proportional to P wherever W > r: the weights are again the constants shrink × P.
            const percent = unfrozen.filter((index) => items[index].percentItem && cmp(items[index].shrink, zero) > 0);
            const shrinking = unfrozen.filter((index) => cmp(items[index].shrink, zero) > 0);
            const offsets = new Set(shrinking.map((index) => items[index].innerOffset === undefined || items[index].innerOffset === null ? null : exact(items[index].innerOffset)));
            const proportional = percent.length && percent.length === shrinking.length && offsets.size === 1 && !offsets.has(null) && !clip(state.region as any, diff(scalar(items[percent[0]].innerOffset!), available), false);
            if (percent.length && !proportional && unfrozen.some((index) => cmp(items[index].shrink, zero) > 0 && (!items[index].percentItem || items[index].innerShare === null))) throw flexUnknown('Shrinking items with percentage bases weigh by inner sizes that are not shares of one width (edges, margins or fixed-size items shrinking with them); not modeled');
            if (unfrozen.some((index) => cmp(items[index].shrink, zero) > 0 && !items[index].percentItem && items[index].innerBase === undefined)) throw flexUnknown('A shrinking item whose content size varies with the viewport is outside the subset');
            const scaled = unfrozen.map((index) => mul(items[index].shrink, items[index].percentItem ? (proportional ? items[index].percentBasis : items[index].innerShare) ?? zero : items[index].innerBase));
            const scaledSum = scaled.reduce(add, zero);
            targets = items.map((item: LineItem, index: number) => {
              if (state.frozen.has(index)) return used[index];
              const k = unfrozen.indexOf(index);
              return cmp(scaledSum, zero) === 0 ? item.base : sum(item.base, times(free, div(scaled[k], scaledSum)));
            });
          }
          // §9.7 step 4d–e: clamp each target into [min, max]; by the sign of the total violation freeze the min
          // violators (positive), the max violators (negative) or all of them (zero).
          let parts: any = [{ region: state.region, under: [], over: [] }];
          for (const index of unfrozen) {
            if (items[index].minimum !== items[index].base) parts = bounded(parts.flatMap((part: any) => {
              const split = partition(part.region, diff(targets[index], items[index].minimum), '>=');
              return [...split.yes.map(r => ({ ...part, region: r })), ...split.no.map(r => ({ ...part, region: r, under: [...part.under, index] }))];
            }));
            if (items[index].maximum) parts = bounded(parts.flatMap((part: any) => {
              if (part.under.includes(index)) return [part];
              const split = partition(part.region, diff(items[index].maximum!, targets[index]), '>=');
              return [...split.yes.map(r => ({ ...part, region: r })), ...split.no.map(r => ({ ...part, region: r, over: [...part.over, index] }))];
            }));
          }
          for (const part of parts) {
            if (!part.under.length && !part.over.length) { results.push({ region: part.region, values: targets, free: diff(available, sum(total(targets), gap)), mode }); continue; }
            const clampOf = (index: any) => part.under.includes(index) ? items[index].minimum : items[index].maximum;
            if (!part.over.length || !part.under.length) { next.push({ region: part.region, frozen: new Map(([...state.frozen, ...[...part.under, ...part.over].map(index => [index, clampOf(index)])] as any)) }); continue; }
            const violation = [...part.under, ...part.over].map(index => diff(clampOf(index)!, targets[index])).reduce((a, b) => sum(a, b));
            const positive = partition(part.region, violation, '>');
            for (const r of positive.yes) next.push({ region: r, frozen: new Map([...state.frozen, ...part.under.map((index: any) => [index, items[index].minimum])]) });
            for (const rest of positive.no) {
              const negative = partition(rest, diff(scalar(zero), violation), '>');
              for (const r of negative.yes) next.push({ region: r, frozen: new Map([...state.frozen, ...part.over.map((index: any) => [index, items[index].maximum])]) });
              for (const r of negative.no) next.push({ region: r, frozen: new Map(([...state.frozen, ...[...part.under, ...part.over].map(index => [index, clampOf(index)])] as any)) });
            }
          }
        }
        states = bounded(next);
      }
      if (states.length) throw new Error('Flex freezing did not converge');
    }
    return results;
  }
  // ---- flex layout (ADR-0011) ----------------------------------------------
  const constantItem = (item: any) => ({ ...item, base: scalar(item.base), minimum: scalar(item.minimum), maximum: item.maximum !== undefined ? scalar(item.maximum) : null, innerBase: sub(sub(item.base, item.edges), item.marginMain ?? zero) });
  // Greedy line breaking by outer hypothetical sizes (constants), split by width thresholds.
  // The fit may differ near the threshold: text widths are upper bounds, and spaces can round in either direction.
  function breakLines(region: Region, available: Expression, hypothetical: (Rational | Expression)[], gapBetween: any, band: any = null) {
    const n = hypothetical.length, done = [];
    let states = [{ region, start: 0, lines: [] }];
    while (states.length) {
      const next = [];
      for (const state of states) {
        if (state.start >= n) { done.push(state); continue; }
        const pending = [{ region: state.region, end: state.start + 1 }];
        while (pending.length) {
          const p = pending.pop();
          const line = [...Array(p!.end - state.start).keys()].map(k => state.start + k);
          if (p!.end >= n) { next.push({ region: p!.region, start: n, lines: [...state.lines, line] }); continue; }
          // Sizes may be affine in the viewport (a percentage flex-basis): the break is then a width threshold too.
          const first = state.start, end = p!.end + 1;
          const need = sum(hypothetical.slice(first, end).map((h: Expression | Rational | null | undefined) => h && typeof h === 'object' && 'b' in h ? h : scalar(h!)).reduce(sum, scalar(zero)), gapBetween(first, end));
          const slack = diff(available, need), upper = band?.space(first, end) ?? zero;
          const split = partition(p!.region, diff(slack, scalar(upper)), '>=');
          for (const r of split.yes) pending.push({ region: r, end: p!.end + 1 });
          for (const r of split.no) {
            const lower = band ? add(band.width(first, end), upper) : zero;
            if (band && cmp(lower, zero) > 0 && partition(r, sum(slack, scalar(lower)), '>=').yes.length) band.fail(r);
            next.push({ region: r, start: p!.end, lines: [...state.lines, line] });
          }
        }
      }
      states = bounded(next);
    }
    return bounded(done);
  }
  // Main-axis start offsets of a line's items: auto margins absorb positive free
  // space, otherwise justify-content distributes it. null = not modeled there.
  function mainStarts(region: Region, values: any, free: Expression, flags: any, gap: Expression | Expression[], main: string, justify: string) {
    const count = values.length, autos = flags.reduce((n: any, f: any) => n + Number(f.autoStart) + Number(f.autoEnd), 0);
    const place = (lead: Expression, extra: Expression, margin: Expression) => {
      let position = lead; const starts: Expression[] = [];
      values.forEach((value: Expression, i: number) => {
        if (flags[i].autoStart) position = sum(position, margin);
        starts.push(position);
        const nextGap = Array.isArray(gap) ? gap[i + 1] ?? scalar(0) : gap;
        position = sum(sum(position, value), sum(nextGap, extra));
        if (flags[i].autoEnd) position = sum(position, margin);
      });
      return starts;
    };
    const none = scalar(0), d = distribution(justify, main as any, count);
    if (!autos && cmp(d.lead, zero) === 0 && cmp(d.extra, zero) === 0) return [{ region, starts: place(none, none, none) }];
    const split = partition(region, free, '>='), out = [];
    for (const r of split.yes) out.push({ region: r, starts: autos ? place(none, none, times(free, div(one, q(autos)))) : place(times(free, d.lead), times(free, d.extra), none) });
    // Negative free space: auto margins are zero and justify falls back or is not modeled.
    for (const r of split.no) out.push({ region: r, starts: d.negative === 'start' || (autos && d.negative === 'same') ? place(none, none, none) : d.negative === 'same' ? place(times(free, d.lead), none, none) : null });
    return out;
  }
  function layoutFlex({ box, style, region, inline, contentInline, knownBlock, blockEdges, available, parents, ancestors, contentOrigin, collect, emit }: { box: Box; style: Styles; region: Region; inline: Expression; contentInline: Expression; knownBlock: Expression | null; blockEdges: any; available: Available; parents: Ancestor[]; ancestors: Ancestor[]; contentOrigin: Axes | null; collect: any; emit: boolean }) {
    const out = [], { main, wrap } = validateFlexContainer(style);
    // An inline row (inlineRow) is one line only where its boxes fit on it: where they do not, they would wrap.
    const inlineRowFits = (r: any) => {
      if (!style.$inlineRow || wrap) return [r];
      const uncertainty = style.$inlineRowSpaces ? mul(q(style.$inlineRowSpaces.indices.size), q('0.0625')) : zero;
      const split = partition(r.region, diff(r.free, scalar(uncertainty)), '>=');
      if (split.no.length) throw Object.assign(new Error(`${box.label}'s inline-level boxes may not fit on one line (where the line is narrower than they are, they wrap onto more lines): that line layout is not modeled`), { code: 'U_LAYOUT_INLINE', box, region: split.no[0] });
      return split.yes.map(region => ({ ...r, region }));
    };
    const fitInline = (box.contract?.overflow ?? 'fit') === 'fit', fitBlock = (box.contract?.overflowBlock ?? 'fit') === 'fit';
    const mainGap = gapSize(style[main === 'inline' ? 'column-gap' : 'row-gap']), crossGap = gapSize(style[main === 'inline' ? 'row-gap' : 'column-gap']);
    const explainTracks = (axis: string) => () => explanation(sizeChain([...parents, { box, style }], axis, { hostInset: options.hostInset }), trackProperties(axis).map(property => fact(box, style, property)));
    const gaps = (gap: Expression, count: number) => times(gap, q(Math.max(0, count - 1)));
    const spaces = style.$inlineRowSpaces;
    const spaceCount = (first: any, end: any) => spaces ? spaces.count[end] - spaces.count[first + 1] : 0;
    const rowGap = (first: any, end: any) => spaces ? scalar(mul(spaces.size, q(spaceCount(first, end)))) : gaps(mainGap, end - first);
    const lineGap = (indices: any) => rowGap(indices[0], indices.at(-1) + 1);
    // Checklist D2: in a column whose height is declared and one constant, the items' percentage heights and bases
    // (and min/max heights) are shares of it: written as px before the items are modeled.
    const columnBasis = main === 'block' && style['block-size'] !== 'auto' && knownBlock && cmp(knownBlock.x, zero) === 0 && cmp(knownBlock.y, zero) === 0 ? knownBlock.b : null;
    // A percentage basis (flex: 1 is 0%) in a column of an indefinite height (its content's, also raised to a min-height)
    // is the content (CSS Flexbox 1 §7.2.3; measured in Chromium, Firefox and WebKit). An auto height is definite where a
    // grid area, a flex line or both insets of an absolute box set it. (Block flow also passes its child's own height.)
    const insets = style.position === 'absolute' && style.top !== 'auto' && style.bottom !== 'auto';
    const definiteHeight = style['block-size'] !== 'auto' || (Boolean(knownBlock) && !available.$minRaised && (available.definiteBlock || insets || (available.flexItem?.main === 'inline' && available.alignBlock === undefined)));
    const contentBasis = main === 'block' && !definiteHeight;
    const columnShares = (child: Box) => {
      if (contentBasis && /%$/.test(String(child.style['flex-basis']))) return { ...child, style: { ...child.style, 'flex-basis': 'content' } };
      if (!columnBasis) return child;
      let st = child.style;
      for (const key of ['block-size', 'flex-basis', 'min-block-size', 'max-block-size']) {
        const m = /^(\d+(?:\.\d+)?)%$/.exec(String(st[key]));
        if (!m) continue;
        const v = mul(columnBasis, div(q(m[1]), q(100))), text = String(number(v));
        if (!/^\d+(?:\.\d{1,20})?$/.test(text) || cmp(q(text), v) !== 0) continue;
        st = { ...st, [key]: `${text}px` };
      }
      return st === child.style ? child : { ...child, style: st };
    };
    // Issue #6: a column item that is not stretched, with an auto width, shrink-wraps its content (fit-content):
    // min(max-content, max(min-content, available)), raised to a px min-width. The state is split where the available
    // width (the content width less the item's margins) crosses the two content widths: at or above the max-content
    // width the item is that px width, at or below the min-content width that px width (and may overflow, aligned as
    // a px width is), and between them as wide as the available width, which is what stretch gives. Measured in
    // Chromium, Firefox and WebKit. Content whose widths are not known stays Unknown (its probe says why).
    const pxLength = /^\d+(?:\.\d+)?px$/;
    // (A non-negative width with an exact decimal text, which may hold more digits than a double; null otherwise.)
    const exactPx = (v: Rational) => { const text = cmp(v, zero) >= 0 ? decimal(v) : null; return text === null ? null : `${text}px`; };
    const fitColumnItems = (state: any) => {
      if (main !== 'block') return [state];
      let states = [state];
      state.children.forEach((child: Box, index: number) => {
        const st = child.style;
        let align; try { align = crossAlignment(style['align-items'], st['align-self']); } catch { return; }
        // width: fit-content is the same shrink-to-fit width, and a width that is not auto is not stretched (CSS
        // Flexbox 1 §9.4 step 11: stretch then aligns it as flex-start).
        const fitWidth = st['inline-size'] === 'fit-content';
        if (fitWidth && align === 'stretch') align = zero;
        if (align === 'stretch' || (st['inline-size'] !== 'auto' && !fitWidth) || String(st['aspect-ratio'] ?? 'auto') !== 'auto' || !['visible', 'clip'].includes(st['overflow-x']) || ['inline-size', 'size'].includes(st['container-type'])) return;
        if (!['auto', '0', '0px'].includes(String(st['min-inline-size'])) && !pxLength.test(String(st['min-inline-size']))) return;
        const margin = (side: string) => ['0', '0px'].includes(String(st[`margin-${side}`])) ? zero : pxLength.test(String(st[`margin-${side}`])) ? px(st[`margin-${side}`]) : null;
        const left = margin('left'), right = margin('right');
        if (left === null || right === null) return;
        const edges = ['left', 'right'].map(side => add(px(st[`padding-${side}`]), px(st[`border-${side}`]))).reduce(add, zero);
        const contentBox = st['box-sizing'] === 'content-box';
        let min, max;
        try { ({ min, max } = frAutoMinimums(child.box, st, state.region, [...parents, { ...ancestors.at(-1)!, style }], true)); }
        catch (error: any) { if (error.code === 'U_LAYOUT_FLEX') error.message = `A column item that is not stretched (align) shrink-wraps its content, and ${error.message.replace(/ \(give it a px width or flex-basis\)$/, ' (give it a px width)')}`; throw error; }
        // The measured max-content width is not capped by the item's own max-width (a flex base size ignores it): the
        // max-width caps it here, never below the padding and border (px only; other values leave the item Unknown).
        const capText = String(st['max-inline-size'] ?? 'none');
        if (capText !== 'none') {
          if (!pxLength.test(capText)) return;
          let cap = add(px(capText), contentBox ? edges : zero);
          if (cmp(cap, edges) < 0) cap = edges;
          if (cmp(max, cap) > 0) max = cap;
        }
        if (pxLength.test(String(st['min-inline-size']))) {
          const floor = add(px(st['min-inline-size']), contentBox ? edges : zero);
          if (cmp(floor, min) > 0) min = floor;
          if (cmp(floor, max) > 0) max = floor;
        }
        const widthOf = (v: Rational) => exactPx(contentBox ? add(v, mul(edges, q(-1))) : v);
        const atMax = widthOf(max), atMin = widthOf(min);
        if (!atMax || !atMin) return;
        const availableWidth = diff(contentInline, scalar(add(left, right)));
        // (The min-width and max-width are folded into the two widths: inert in every part.) solve() resolves the item's
        // style again, so the change travels to it with the available size ($fitContent).
        const rewrite = (s: { region: Region; children: StyledBox[] }, r: Region, change: { 'inline-size': string; } | { 'align-self': string; 'inline-size': string; }) => { const fit = { ...change, 'min-inline-size': 'auto', 'max-inline-size': 'none' };
          return { ...s, region: r, children: s.children.map((c: StyledBox, j: number) => j === index ? { ...c, style: { ...c.style, ...fit }, fitContent: fit } : c) }; };
        states = bounded(states.flatMap(s => {
          const wide = partition(s.region, diff(availableWidth, scalar(max!)), '>=');
          return [...wide.yes.map(r => rewrite(s, r, { 'inline-size': atMax })), ...wide.no.flatMap(r => {
            const between = partition(r, diff(availableWidth, scalar(min!)), '>');
            return [...between.yes.map(r2 => rewrite(s, r2, { 'align-self': 'stretch', 'inline-size': 'auto' })), ...between.no.map(r2 => rewrite(s, r2, { 'inline-size': atMin }))];
          })];
        }));
      });
      return states;
    };
    for (const state of collect(region, emit).flatMap(fitColumnItems)) {
      // Absolutely positioned (and fixed) children are not flex items (CSS Flexbox 1 §4.1): they are laid out against their
      // containing block once the container's size is known (placeOutOfFlow). On an axis whose insets are both auto they sit
      // at their static position: as if each were the container's sole item, with stretch as flex-start and auto margins as 0.
      // That is where the content box starts when the container aligns to the start (ltr; justify-content, align-content and
      // the item's align-self or the container's align-items at the start); otherwise it is not known (Unknown there).
      const outOfFlow = state.children.filter((child: StyledBox) => child.style.position === 'absolute');
      state.children = state.children.filter((child: StyledBox) => child.style.position !== 'absolute');
      const atStart = (value: string | null | undefined) => ['normal', 'stretch', 'start', 'flex-start', 'self-start'].includes(String(value ?? 'normal'));
      const startAligned = (item: StyledBox) => style.direction !== 'rtl' && ['row', 'column'].includes(String(style['flex-direction'] ?? 'row')) && ['normal', 'start', 'flex-start', ...(main === 'inline' ? ['left'] : [])].includes(String(style['justify-content'] ?? 'normal'))
        && atStart(style['align-content']) && atStart(String(item.style['align-self'] ?? 'auto') === 'auto' ? style['align-items'] : item.style['align-self'])
        && ['margin-left', 'margin-top'].every(key => ['0', '0px', 'auto', undefined].includes(item.style[key] === undefined ? undefined : String(item.style[key])));
      const placeOutOfFlow = (endings: Region[], contentBlock: Expression, blockSize: Expression) => {
        if (!outOfFlow.length) return endings;
        // WebKit lays the absolute children of a flex container that a row flex stretches to a border box of 0 against
        // its unstretched content height (Chromium and Firefox against 0; measured: top 0% / bottom 50% over a 40px
        // child is 20px in WebKit, 0 in the others; 0.5px, padding, a grid parent or display: block agree). A child placed
        // by the containing block's height is Unknown where that size can be 0 (found by the safe-subset fuzzer).
        const stretchedRow = available.flexItem?.main === 'inline' && available.block && available.alignBlock === undefined;
        const byHeight = (item: StyledBox) => String(item.style.bottom ?? 'auto') !== 'auto' || ['top', 'block-size', 'min-block-size', 'max-block-size'].some(key => /%/.test(String(item.style[key] ?? '')));
        if (stretchedRow && outOfFlow.some(byHeight) && endings.some(r => clip(r, times(blockSize, minusOne), false))) throw flexUnknown(`${box.label}: a row flex may stretch it to a height of 0, where WebKit places its absolute children by its content height (Chromium and Firefox by 0)`);
        const finalAncestors = [...parents, { ...ancestors.at(-1), block: contentBlock, paddingBlock: diff(blockSize, scalar(add(px(style['border-top']), px(style['border-bottom'])))) }];
        for (const item of outOfFlow) endings = bounded(distinctRegions(endings.flatMap(r => solveOutOfFlow(item, r, finalAncestors as any, style, emit, startAligned(item) ? (contentOrigin ?? null) : undefined))));
        return endings;
      };
      if (columnBasis || contentBasis) state.children = state.children.map(columnShares);
      const model = state.children.map((child: Box) => {
        try {
          const align = crossAlignment(style['align-items'], child.style['align-self']);
          // A column item that is not stretched is as wide as its own px width.
          if (main === 'block' && align !== 'stretch' && !/^\d+(?:\.\d+)?px$/.test(child.style['inline-size'])) throw flexUnknown('A column item that is not stretched (align) shrink-wraps its content; give it a px width');
          // px margins of a row item: its outer main size (base, minimum, maximum) includes them; layoutFlex lays the
          // item out inside them on both axes.
          const m = (side: string) => /^\d+(?:\.\d+)?px$/.test(String(child.style[`margin-${side}`])) ? px(child.style[`margin-${side}`]) : main === 'inline' && ['left', 'right'].includes(side) && /^-\d+(?:\.\d+)?px$/.test(String(child.style[`margin-${side}`])) ? q(String(child.style[`margin-${side}`]).slice(0, -2)) : zero;
          const margins = { left: m('left'), right: m('right'), top: m('top'), bottom: m('bottom') };
          // A row item sized by its content (flex-basis auto or content, auto width): its max- and min-content widths
          // are its flex base size and automatic minimum.
          // (A px basis with min-width auto too: its automatic minimum is the min-content width, §4.5.)
          const pxBasis = /^\d+(?:\.\d+)?px$/.test(String(child.style['flex-basis'])) && child.style['min-inline-size'] === 'auto';
          // (An auto basis with a px min-width: the base is still the content size; the min-width only clamps the
          // hypothetical size, issue #7. Measured in Chromium, Firefox and WebKit.)
          const autoBasis = ['auto', 'content'].includes(String(child.style['flex-basis']));
          // (An aspect-ratio: its content size comes from the cross size through the ratio, not from its content — an
          // empty `aspect-ratio: 2; height: 40px` item has an 80px base in Chromium, Firefox and WebKit. Not derived
          // here: Unknown.)
          // (A percentage basis with an explicit min-width needs no content: its minimum is that min-width, flex.ts.)
          // (A clipping scroll container, overflow: hidden on both axes, has no automatic minimum, but its max-content
          // width is still its flex base size: only that is measured. overflow: auto / scroll may add a scrollbar to it.)
          const hiddenOverflow = ['hidden', 'clip', 'visible'].includes(child.style['overflow-x']) && ['hidden', 'clip', 'visible'].includes(child.style['overflow-y']) && [child.style['overflow-x'], child.style['overflow-y']].includes('hidden');
          const contentSized = main === 'inline' && (autoBasis || (/%$/.test(String(child.style['flex-basis'])) && child.style['min-inline-size'] === 'auto') || pxBasis) && child.style['inline-size'] === 'auto'
            && (['auto', '0', '0px'].includes(String(child.style['min-inline-size'])) || (autoBasis && /^\d+(?:\.\d+)?px$/.test(String(child.style['min-inline-size'])))) && (['visible', 'clip'].includes(child.style['overflow-x']) || (autoBasis && hiddenOverflow)) && !['inline-size', 'size'].includes(child.style['container-type'])
            && (child.style['aspect-ratio'] ?? 'auto') === 'auto';
          // An auto basis with a px or percentage width and min-width auto (overflow visible): the automatic minimum is
          // min(the width, its content's min-content width) (§4.5); only the min-content width is measured. Where it is
          // not known, the item keeps the old model (a minimum at most its base, Unknown if it would shrink) and the
          // reason is kept for that Unknown. (An item that does not shrink never reaches its minimum: not measured.)
          // (A px basis with a px width: its minimum min(the width, the content) may exceed the base, so it is measured
          // whether or not the item shrinks.)
          const pxBasisWidth = /^\d+(?:\.\d+)?px$/.test(String(child.style['flex-basis'])) && /^\d+(?:\.\d+)?px$/.test(String(child.style['inline-size']));
          const specifiedMinimum = main === 'inline' && ((autoBasis && cmp(q(String(child.style['flex-shrink'])), zero) > 0 && /^\d+(?:\.\d+)?(?:px|%)$/.test(String(child.style['inline-size']))) || pxBasisWidth) && child.style['min-inline-size'] === 'auto'
            && ['visible', 'clip'].includes(child.style['overflow-x']) && ['visible', 'clip'].includes(child.style['overflow-y']) && !['inline-size', 'size'].includes(child.style['container-type']) && (child.style['aspect-ratio'] ?? 'auto') === 'auto'
            && (child.box.text || child.box.children.length);
          let contentSizes = contentSized ? frAutoMinimums(child.box, child.style, state.region, [...parents, { ...ancestors.at(-1)!, style }], /%$/.test(String(child.style['flex-basis'])) || pxBasis ? 'min' : ['visible', 'clip'].includes(child.style['overflow-x']) ? true : 'max') : null, minimumUnknown = null;
          if (specifiedMinimum) {
            try { contentSizes = frAutoMinimums(child.box, child.style, state.region, [...parents, { ...ancestors.at(-1)!, style }], 'min'); }
            catch (error: any) { if (!/^U_/.test(String(error.code))) throw error; minimumUnknown = error.message.replace(/ \(give it [^()]*\)$/, ''); }
          }
          // A vw max-width that flex.ts treats as never capping (maxNeverCaps): the max-content width must fit that
          // fraction of the narrowest viewport. Checked here, on the measured max-content width itself, so it does not
          // depend on whether the measurement was capped by max-width.
          const vwMax = /^(\d+(?:\.\d+)?)vw$/.exec(String(child.style['max-inline-size']));
          if (vwMax && contentSizes?.max) {
            const edgeOf = (key: string) => ['ua', undefined, '0', '0px'].includes(child.style[key]) ? zero : px(child.style[key]);
            const edges = ['padding-left', 'padding-right', 'border-left', 'border-right'].map(edgeOf).reduce(add, zero);
            const cap = add(mul(domain.min, div(q(vwMax[1]), q(100))), child.style['box-sizing'] === 'content-box' ? edges : zero);
            if (cmp(contentSizes.max, cap) > 0) throw flexUnknown(`${child.box.label}: max-width ${child.style['max-inline-size']} may cap its content width at the narrowest viewports`);
          }
          let item: any = flexItem(child.style, { empty: !child.box.text && !child.box.children.length, axis: main, ...(contentSizes ? { contentSizes } : {}) } as any);
          if (minimumUnknown && item.automaticBelowBase) item = { ...item, minimumUnknown };
          const marginMain = main === 'inline' ? add(margins.left, margins.right) : add(margins.top, margins.bottom);
          if (cmp(add(add(margins.left, margins.right), add(margins.top, margins.bottom)), zero) !== 0) {
            if ((item.autoStart || item.autoEnd) && cmp(marginMain, zero) !== 0) throw flexUnknown('A flex item with both auto and px main-axis margins is outside the subset');
            if (style.direction === 'rtl' && cmp(margins.left, margins.right) !== 0) throw flexUnknown('Unequal inline margins of a flex item in rtl are outside the subset');
            // A content-sized column item gets its margins when it is measured.
            item = item.base === 'content' ? { ...item, marginMain } : { ...item, base: add(item.base, marginMain), minimum: item.minimum === 'content' ? item.minimum : add(item.minimum, marginMain), ...(item.maximum !== undefined ? { maximum: add(item.maximum, marginMain) } : {}), marginMain };
          }
          return { child, item, align, margins };
        } catch (error: any) { error.box ??= child.box; throw error; }
      });
      const inheritedOf = (entry: { child: StyledBox; item: FlexItem; align: string | Rational; margins: Sides }) => entry.child.inherited ?? style;
      const itemAvailable = (entry: { child: StyledBox; item: FlexItem; align: string | Rational; margins: Sides }, extra: any) => ({ ...extra,
        ...(entry.margins ? { ...(extra.inline ? { inline: diff(extra.inline, scalar(add(entry.margins.left, entry.margins.right))) } : {}), ...(extra.block ? { block: diff(extra.block, scalar(add(entry.margins.top, entry.margins.bottom))) } : {}),
          ...(extra.origin ? { origin: { inline: sum(extra.origin.inline, scalar(entry.margins.left)), block: sum(extra.origin.block, scalar(entry.margins.top)) } } : {}), marginEnd: { inline: entry.margins.right, block: entry.margins.bottom } } : {}),
        // A percentage resolves against the container's size, not the area left after the item's margins (measured:
        // height: 50% with margin-top: 10px in a 100px row is 50px; width: 100% with margins in a column).
        ...(knownBlock ? { percentBlock: knownBlock } : {}), ...(main === 'block' && extra.inline ? { percentInline: extra.inline } : {}),
        flexItem: { main, ...(entry.item.maxNeverCaps ? { maxNeverCaps: true } : {}) }, ...(main === 'block' ? { flexBlockMinimum: true } : {}), ...(entry.child.fitContent ? { $fitContent: entry.child.fitContent } : {}),
        // Checklist D2: the item's height is definite — stretched in a single-line row of a definite height, or flexed
        // in a column of a definite height, or from a px flex-basis in any column — so its children's percentage heights resolve against it (measured in
        // Chromium, Firefox and WebKit).
        ...(knownBlock && ((main === 'inline' && !wrap && entry.align === 'stretch' && entry.child.style['block-size'] === 'auto') || (main === 'block' && (definiteHeight || /^(?:0|\d+(?:\.\d+)?px)$/.test(String(entry.child.style['flex-basis']))))) ? { definiteBlock: true } : {}),
        ...(entry.align !== 'stretch' ? (main === 'inline' ? { alignBlock: entry.align } : { alignInline: entry.align }) : {}) });
      if (main === 'inline') {
        // A percentage basis (a frozen item): its size is that share of the content width (plus its edges in
        // content-box), affine in the viewport. Where its minimum would exceed that, the browser would use the
        // minimum instead: Unknown there. In a wrapping container its size breaks lines at width thresholds.
        // Where an item's minimum exceeds its share (P% of a narrow container), its hypothetical size is the minimum
        // (§9.7): the region is split there. Below, the item starts at the minimum (shrink mode freezes it there; grow
        // mode grows it from its base and clamps it to the minimum).
        let parts = [{ region: state.region, below: new Set() }];
        // (A linear basis, checklist D2: its calc() / vw length evaluated against the content width.)
        // A min() / max() / clamp() basis is piecewise: the parts are split where each piece holds (picks).
        model.forEach((entry: FlexEntry, index: number) => {
          if (!entry.item.linearBasis || !/\b(?:min|max|clamp)\(/.test(entry.item.linearBasis)) return;
          parts = bounded(parts.flatMap((part: any) => lengthPieces(entry.item.linearBasis, contentInline, part.region, entry.child.style).filter((piece: any) => piece.region).map((piece: any) => ({ ...part, region: piece.region, picks: new Map([...(part.picks ?? []), [index, piece.value]]) }))));
        });
        const percentBase = (entry: FlexEntry, part: any) => sum(sum(entry.item.linearBasis ? (part?.picks?.get(model.indexOf(entry)) ?? lengthPieces(entry.item.linearBasis, contentInline, (null)!, entry.child.style)[0].value) : times(contentInline, entry.item.percentBasis), scalar(entry.item.contentBox ? entry.item.edges : zero)), scalar(entry.item.marginMain ?? zero));
        model.forEach((entry: FlexEntry, index: number) => {
          if (entry.item.percentBasis === undefined || cmp(entry.item.shrink, zero) === 0) return;
          const minimum = scalar(constantItem(entry.item).minimum.b ?? entry.item.minimum);
          parts = bounded(parts.flatMap((part: any) => { const split = partition(part.region, diff(percentBase(entry, part), minimum), '>='); return [...split.yes.map(r => ({ region: r, below: part.below, picks: part.picks })), ...split.no.map(r => ({ region: r, picks: part.picks, below: new Set([...part.below, index]) }))]; }));
        });
        // A px max-width on a percentage item (§9.7): where its share exceeds the maximum, its hypothetical size is the
        // maximum (it then shrinks from the share, or is frozen there when the line grows); the region is split there.
        model.forEach((entry: FlexEntry, index: number) => {
          if (entry.item.percentBasis === undefined || entry.item.maximum === undefined) return;
          const maximum = scalar(entry.item.maximum);
          parts = bounded(parts.flatMap((part: any) => { const split = partition(part.region, diff(maximum, percentBase(entry, part)), '>='); return [...split.yes.map(r => ({ ...part, region: r })), ...split.no.map(r => ({ ...part, region: r, above: new Set([...(part.above ?? []), index]) }))]; }));
        });
        for (const part of parts) {
        const items = model.map((entry: FlexEntry, index: number) => {
          const item = constantItem(entry.item);
          if (entry.item.percentBasis === undefined) return item;
          // Its outer size: the share, its edges in content-box, and its main-axis margins.
          const base = percentBase(entry, part);
          if (cmp(entry.item.shrink, zero) === 0 && clip(part.region, diff(item.minimum, base), true)) throw flexUnknown(`${entry.child.box.label}: its minimum width can exceed its flex-basis ${entry.child.style['flex-basis']} here, which is not modeled`);
          // A non-shrinking item never goes below its base; a shrinking one down to its (explicit) minimum.
          // Its inner base size is P% of the content width when it has no constant part (no edges, margins or
          // content-box padding): shrinking is then weighted by the constant shrink × P (innerShare).
          const constantPart = add(entry.item.contentBox ? zero : mul(entry.item.edges, q(-1)), zero);
          const innerShare = !entry.item.linearBasis && cmp(constantPart, zero) === 0 && cmp(entry.item.marginMain ?? zero, zero) === 0 && (!entry.item.contentBox || cmp(entry.item.edges, zero) === 0) ? entry.item.percentBasis : null;
          // (innerOffset: r with the inner size P·(W − r), border-box edges e over P; null for a calc() / vw basis.)
          const innerOffset = !entry.item.linearBasis && cmp(entry.item.percentBasis, zero) > 0 ? (entry.item.contentBox ? zero : div(entry.item.edges, entry.item.percentBasis)) : null;
          const below = part.below.has(index), above = (part as any).above?.has(index) ?? false;
          // A percentage width whose share is below the measured content minimum: the automatic minimum is the share
          // itself (the specified size suggestion, §4.5), so the item keeps its base — frozen there when the line shrinks.
          if (below && entry.item.minimumCappedByBase) return { ...item, base, minimum: base, shrink: zero, maximum: entry.item.maximum !== undefined && cmp(entry.item.grow, zero) > 0 ? item.maximum : null, baseAtLeastMinimum: true, innerShare, innerOffset, percentItem: true };
          // The maximum matters above it, or when the item grows (it never exceeds its share by shrinking).
          const maximum = entry.item.maximum !== undefined && (above || cmp(entry.item.grow, zero) > 0) ? item.maximum : null;
          return { ...item, base, minimum: cmp(entry.item.shrink, zero) === 0 && !above ? base : item.minimum, maximum, baseAboveMaximum: above, baseAtLeastMinimum: !below, baseBelowMinimum: below, innerShare, innerOffset, percentItem: true };
        });
        // Lines break by the hypothetical main sizes: the base clamped by the maximum, then the minimum (§9.3, §9.7;
        // measured: a 180px item with max-width: 20px takes 20px of its line).
        const hypothetical = wrap ? items.map((item: any, i: number) => item.baseBelowMinimum ? item.minimum : model[i].item.percentBasis !== undefined ? (item.baseAboveMaximum ? maximumConstant(item.maximum, item.minimum) : item.base) : maximumConstant(item.maximum && constantLess(item.maximum, item.base) ? item.maximum : item.base, item.minimum).b) : items.map((item: any) => item.base);
        // (An inline row: up to 1/16px of slack per box sized by its content, over the 1/64px the text widths are rounded
        // up by and Firefox's narrower text, measured up to 0.053px; a box of px width is exact.)
        const contentSized = (i: number) => !/^\d+(?:\.\d+)?px$/.test(String(model[i].child.style['inline-size']));
        const band = style.$inlineRow ? {
          width: (from: number, to: number) => mul(q([...Array(to - from).keys()].filter(k => contentSized(from + k)).length), q('0.0625')),
          space: (from: number, to: number) => mul(q(spaceCount(from, to)), q('0.0625')),
          fail: (r: Region) => { throw Object.assign(new Error(`${box.label}'s inline-level boxes break onto a new line near a width where their measured sizes cannot tell whether the next box still fits: that line break is not known`), { code: 'U_LAYOUT_INLINE', box, region: r }); },
        } : null;
        const sets = wrap ? breakLines(part.region, contentInline, hypothetical, rowGap, band) : [{ region: part.region, lines: model.length ? [model.map((_: FlexEntry, i: number) => i)] : [] }];
        for (const set of sets) {
          let combos: any = [{ region: set.region, lines: [] }];
          for (const indices of set.lines) combos = bounded(combos.flatMap((c: { region: Region; lines: { indices: number[]; values: Expression[]; starts: Expression[] }[] }) => resolveFlexLine(c.region, contentInline, indices.map((i: any) => items[i]), lineGap(indices))
            .flatMap(r => inlineRowFits(r))
            // (A box wider than the line, alone on it, starts at the line's start whatever text-align says: CSS Text 3
            // §6.1, measured; flex would center it unsafely.)
            .flatMap(r => style.$inlineRow && wrap ? (() => {
              const split = partition(r.region, r.free, '>=');
              // A box wider than the line is shrink-to-fit there: min(max-content, max(min-content, the line)). Only a
              // box of px width keeps its width; any other may be narrower in the browsers: Unknown.
              const fixed = indices.every((i: any) => /^\d+(?:\.\d+)?px$/.test(String(model[i].child.style['inline-size'])));
              if (split.no.length && !fixed) throw Object.assign(new Error(`${box.label}: one of its inline-level boxes is wider than its line, where it shrinks to fit the line if its content can wrap; that width is not modeled (give it a px width)`), { code: 'U_LAYOUT_INLINE', box, region: split.no[0] });
              return [...split.yes.map(region => ({ ...r, region, justify: style['justify-content'] })), ...split.no.map(region => ({ ...r, region, justify: 'flex-start' }))];
            })() : [{ ...r, justify: style['justify-content'] }])
            .flatMap(r => mainStarts(r.region, r.values, r.free, indices.map((i: any) => items[i]), spaces ? indices.map((i: any) => spaces.indices.has(i) ? scalar(spaces.size) : scalar(0)) : mainGap, main, r.justify)
              .map(m => ({ region: m.region, lines: [...c.lines, { indices, values: r.values, starts: m.starts }] })))));
          for (const combo of combos) {
            // The last item's end margin may stick out (it hides nothing; measured for grid and flex items).
            for (const line of combo.lines) if (emit) obligation(contentInline, diff(sum(total(line.values), lineGap(line.indices)), scalar(line.indices.length ? model[line.indices.at(-1)].margins.right : zero)), box, combo.region, 'E_LAYOUT_TRACKS', 'inline', mustFit(box, style, 'x'), explainTracks('inline'), () => ({ layout: 'flex' }));
            if (!block) {
              let endings = [combo.region];
              for (const line of combo.lines) line.indices.forEach((i: any, k: number) => { endings = bounded(endings.flatMap(r => solve(model[i].child.box, itemAvailable(model[i], { inline: line.values[k], fitInline }), r, ancestors, inheritedOf(model[i]), emit).map((result: any) => result.region))); });
              if (outOfFlow.length) throw flexUnknown('Absolute children of a flex container whose height is not known');
              for (const r of endings) out.push(finish(box, style, r, inline, contentInline, null, null, available, parents, emit));
              continue;
            }
            const lineOffsets = style.$inlineRow ? combo.lines.map((line: { indices: number[]; values: Expression[]; starts: Expression[] }) => inlineRowOffsets(box, line.indices.map((i: any) => model[i].child.box), style.$inlineRow, combo.region)) : null;
            // Cross sizes of the lines: a definite single flex line is the container. An inline line uses its own height.
            let measured = [{ region: combo.region, sizes: combo.lines.map(() => scalar(0)) }];
            if (wrap || !knownBlock || lineOffsets) combo.lines.forEach((line: any, l: any) => line.indices.forEach((i: any, k: any) => {
              // An item's hypothetical cross size is its content height raised to its px min-height (§9.4): the line is the
              // tallest of them, and the item is then stretched to the line (never below that minimum).
              const ms = model[i].child.style, minCross = /^\d+(?:\.\d+)?px$/.test(String(ms['min-block-size'])) ? add(px(ms['min-block-size']), ms['box-sizing'] === 'content-box' ? ['top', 'bottom'].map(side => add(px(ms[`padding-${side}`]), px(ms[`border-${side}`]))).reduce(add, zero) : zero) : null;
              measured = bounded(measured.flatMap(m => solve(model[i].child.box, itemAvailable(model[i], { inline: line.values[k], ...(minCross ? { $crossMeasure: true } : {}) }), m.region, ancestors, inheritedOf(model[i]), false)
                .flatMap((result: any) => { if (!result.block) throw flexUnknown(`${model[i].child.box.label}'s height is not known, so the height of its flex line is not either`); return result; }).flatMap((result: any) => (minCross ? maximum(result.region, result.block, scalar(minCross)) : [{ region: result.region, value: result.block }]).flatMap(h => maximum(h.region, m.sizes[l], sum(h.value, scalar(add(add(model[i].margins.top, model[i].margins.bottom), lineOffsets?.[l][k] ?? zero)))).map(mx => ({ region: mx.region, sizes: m.sizes.map((v: Expression, j: number) => j === l ? mx.value : v) }))))));
            }));
            else measured = [{ region: combo.region, sizes: [knownBlock] }];
            for (const m of measured) {
              const crossGaps = gaps(crossGap, combo.lines.length), used = sum(total(m.sizes), crossGaps);
              let stretched = [{ region: m.region, sizes: m.sizes }];
              if (wrap && knownBlock && ['normal', 'stretch'].includes(style['align-content'])) stretched = clamp(m.region, diff(knownBlock, used)).map(({ region: r, value: extra }) => ({ region: r, sizes: m.sizes.map((v: Expression) => sum(v, times(extra, div(one, q(combo.lines.length))))) }));
              for (const st of stretched) {
                const contentBlock = knownBlock ?? used, blockSize = sum(contentBlock, blockEdges);
                if (emit && knownBlock) pageFlowObligation(ancestors.at(-1), contentOrigin, knownBlock, used, st.region, mustFit(box, style, 'y'), explainTracks('block'), () => ({ layout: 'flex' }));
                let endings = [st.region], lineStart = scalar(0);
                // (Only measured: the items are laid out when this box is, see the grid's rows.)
                if (emit) combo.lines.forEach((line: { indices: number[]; values: Expression[]; starts: Expression[] }, l: number) => {
                  const top = lineStart;
                  line.indices.forEach((i, k: number) => {
                    const lower = lineOffsets?.[l][k] ?? zero;
                    const origin = line.starts ? offset(contentOrigin, line.starts[k], sum(top, scalar(lower))) : null;
                    endings = bounded(endings.flatMap(r => solve(model[i].child.box, itemAvailable(model[i], { inline: line.values[k], block: diff(st.sizes[l], scalar(lower)), origin, fitInline, fitBlock }), r, ancestors, inheritedOf(model[i]), emit).map((result: Sized) => result.region)));
                  });
                  lineStart = sum(sum(lineStart, st.sizes[l]), crossGap);
                });
                endings = placeOutOfFlow(endings, contentBlock, blockSize);
                for (const r of endings) out.push(finish(box, style, r, inline, contentInline, blockSize, contentBlock, available, parents, emit));
              }
            }
          }
        }
        }
        continue;
      }
      // Column: the main axis is the block axis; items are as wide as the content box unless aligned.
      if (!block) {
        let endings = [state.region];
        for (const entry of model) endings = bounded(endings.flatMap(r => solve(entry.child.box, itemAvailable(entry, { inline: contentInline, fitInline }), r, ancestors, inheritedOf(entry), emit).map((result: Sized) => result.region)));
        if (outOfFlow.length) throw flexUnknown('Absolute children of a flex container whose height is not known');
        for (const r of endings) out.push(finish(box, style, r, inline, contentInline, null, null, available, parents, emit));
        continue;
      }
      // Measure content-sized items (their block size is both base and minimum).
      let measured = [{ region: state.region, items: model.map((entry: { child: StyledBox; item: FlexItem; align: string | Rational; margins: Sides }) => entry.item.minimum === 'content' ? null : constantItem(entry.item)) }];
      model.forEach((entry: FlexEntry, i: number) => {
        if (entry.item.minimum !== 'content') return;
        measured = bounded(measured.flatMap(m => solve(entry.child.box, itemAvailable(entry, { inline: contentInline }), m.region, ancestors, inheritedOf(entry), false)
          .flatMap((result: Sized) => { const outer = sum(result.block!, scalar(entry.item.marginMain ?? zero));
            // With an explicit minimum the item is an ordinary one from its measured base (it may shrink below its
            // content down to that minimum, and its hypothetical size is at least it).
            // Its shrink weight is its inner base (§9.7), known when the measured base is a constant; otherwise left
            // out, and the line is Unknown if it shrinks (it was read as undefined: found by the safe-subset fuzzer).
            // (A zero or px base beside the measured minimum: split where the content is taller than the base.)
            const put = (region: Region, item: any) => ({ region, items: m.items.map((v: FlexItem | null, j: number) => j === i ? item : v) });
            if (entry.item.base !== 'content') {
              const own = { ...constantItem({ ...entry.item, minimum: zero }), minimum: outer }, split = partition(result.region, diff(own.base, outer), '>=');
              return [...split.yes.map(r => put(r, { ...own, baseAtLeastMinimum: true })), ...split.no.map(r => put(r, { ...own, baseBelowMinimum: true }))];
            }
            const constantOuter = cmp(outer.x, zero) === 0 && cmp(outer.y, zero) === 0 ? evaluate(outer, { x: zero, y: zero }) : null;
            const item = entry.item.contentMinimum !== undefined ? { ...entry.item, base: outer, minimum: scalar(add(entry.item.contentMinimum, entry.item.marginMain ?? zero)), contentMinimum: undefined, ...(constantOuter ? { innerBase: sub(sub(constantOuter, entry.item.edges), entry.item.marginMain ?? zero) } : {}) } : { ...entry.item, base: outer, minimum: outer, content: true };
            return [put(result.region, item)]; })));
      });
      for (const m of measured) {
        let lines;
        // A content-sized item below its px min-height grows from its content in Chromium and Firefox and from the
        // min-height in WebKit: the shares of the other growing items differ.
        const growing = m.items.filter((item: any) => cmp(item.grow, zero) > 0);
        if (knownBlock && growing.length > 1) m.items.forEach((item: any, i: number) => {
          if (model[i].item.contentMinimum !== undefined && cmp(item.grow, zero) > 0 && clip(m.region, diff(item.minimum, item.base), true)) throw flexUnknown(`${model[i].child.box.label}: a growing item whose content is shorter than its min-height shares the free space differently in WebKit`);
        });
        if (knownBlock) lines = resolveFlexLine(m.region, knownBlock, m.items, gaps(mainGap, m.items.length));
        else {
          // The container is as tall as its items' hypothetical sizes, whatever they grow by: no space is left to share.
          const values = m.items.map((item: any) => item.content || item.baseAtLeastMinimum ? item.base : item.baseBelowMinimum ? item.minimum : maximumConstant(item.base, item.minimum));
          lines = [{ region: m.region, values, free: scalar(0) }];
        }
        for (const line of lines) for (const placed of mainStarts(line.region, line.values, line.free, m.items, mainGap, main, style['justify-content'])) {
          const used = sum(total(line.values), gaps(mainGap, line.values.length));
          const contentBlock = knownBlock ?? used, blockSize = sum(contentBlock, blockEdges);
          // The last item's bottom margin may stick out (it hides nothing).
          if (emit && knownBlock) pageFlowObligation(ancestors.at(-1), contentOrigin, knownBlock, diff(used, scalar(model.length ? model.at(-1).margins.bottom : zero)), placed.region, mustFit(box, style, 'y'), explainTracks('block'), () => ({ layout: 'flex' }));
          let endings = [placed.region];
          // (Only measured: the items are laid out when this box is, see the grid's rows.)
          if (emit) model.forEach((entry: { child: StyledBox; item: FlexItem; align: string | Rational; margins: Sides }, i: number) => {
            const origin = placed.starts ? offset(contentOrigin, scalar(0), placed.starts[i]) : null;
            endings = bounded(endings.flatMap(r => solve(entry.child.box, itemAvailable(entry, { inline: contentInline, block: line.values[i], origin, fitInline, fitBlock }), r, ancestors, inheritedOf(entry), emit).map((result: any) => result.region)));
          });
          endings = placeOutOfFlow(endings, contentBlock, blockSize);
          for (const r of endings) out.push(finish(box, style, r, inline, contentInline, blockSize, contentBlock, available, parents, emit));
        }
      }
    }
    return out;
  }
  // Inline content of a text leaf: phrasing elements that stay display: inline add no geometry when
  // they have no horizontal padding, border or margin (and keep a font-derived contract's font).
  // Each gets its own computed style and DOM facts as a row without a rectangle.
  // Replaced elements: atomic inline boxes inside text.
  const atomicTags = ['img', 'svg', 'video', 'canvas', 'iframe', 'input', 'button', 'select', 'textarea', 'picture', 'object', 'embed'];
  const fontKeys = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'text-transform'];
  // Inherited values that decide how a text run breaks into lines and is shaped (inlineContent: the same inside text).
  const inlineRunKeys = ['white-space', 'text-wrap-mode', 'word-break', 'word-spacing', 'overflow-wrap', 'hyphens', 'writing-mode', 'font-variant', 'font-stretch', 'font-kerning', 'text-rendering', 'tab-size'];
  // Generated content outside a grid/flex container (a leaf, inline content, or a container whose children are
  // not collected here) has no modeled box: Unknown unless it generates nothing.
  // Generated text is allowed where it cannot change the geometry: in a leaf with px width and height, or in a
  // text leaf whose measured content already holds it (at its start for ::before, its end for ::after), set in the
  // leaf's font. It is recorded as the box's generated text (accessible names include it).
  // Generated text (from generatedElsewhere) whose ::before or ::after has its own text-autospace.
  const ownAutospace = new WeakSet();
  // Whether ::before or ::after generates a box in flow.
  const generatesInFlow = (box: Box, style: Styles, region: Region, parents: Ancestor[]) => !box.pseudo && ['before', 'after'].some(kind => styles({ ...box, path: `${box.path}/${kind === 'before' ? -1 : (box.children ?? []).length}`, label: `${box.label}::${kind}`, children: [], pseudo: kind, origin: box }, region, [...parents, { box, style }], style, false, false, new Set([`::${kind}`]))
    .some(c => (c.style.content ?? 'none') !== 'none' && c.style.display !== 'none' && c.style.position !== 'absolute'));
  function generatedElsewhere(box: Box, region: Region, parents: Ancestor[], inheritedStyle: Styles) {
    if (box.pseudo) return null;
    const generated: Record<string, any> = {};
    let deferred = null; // the first error, raised once both kinds are recorded
    for (const kind of ['before', 'after']) {
      const pbox = { ...box, origin: box, path: `${box.path}/${kind === 'before' ? -1 : (box.children ?? []).length}`, label: `${box.label}::${kind}`, children: [], pseudo: kind };
      for (const c of styles(pbox, region, parents, inheritedStyle, false, false, new Set([`::${kind}`]))) {
        const content = c.style.content ?? 'none';
        if (content === 'none' || c.style.display === 'none') continue;
        const text = content.startsWith('text:') ? content.slice(5) : null;
        const fixed = !(box.children ?? []).length && !box.inline?.length && ['inline-size', 'block-size'].every(key => /^\d+(?:\.\d+)?px$/.test(inheritedStyle[key])) && c.style.position === 'static';
        const measured = box.contract?.textMetrics?.text, collapsedText = text?.replace(/\s+/g, ' ').trim();
        const inMeasure = text !== null && typeof measured === 'string' && collapsedText && (kind === 'before' ? measured.startsWith(collapsedText) : measured.endsWith(collapsedText)) && c.style.position === 'static'
          && ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'text-transform'].every(key => c.style[key] === inheritedStyle[key]) && c.style.display === 'inline';
        // An absolutely positioned generated box of a leaf (a hit-area expansion, a check mark) is out of flow: it is laid
        // out after the leaf, against its containing block (leafPseudo).
        if (text === null && c.style.position === 'absolute' && !(box.children ?? []).length && !box.inline?.length) { box.absolutePseudo = [...new Set([...(box.absolutePseudo ?? []), kind])]; continue; }
        // Generated text is recorded (path, contract selector, kind, text) so a text resolver can measure it with the
        // leaf's content and analyse again (withGeneratedText in /text).
        if (text !== null && !generatedTexts.some(g => g.path === box.path && g.kind === kind && g.text === text)) generatedTexts.push({ path: box.path, box: box.label, ...(box.contractSelector ? { selector: box.contractSelector } : {}), kind, text });
        if (text === null || !(fixed || inMeasure)) { deferred ??=  Object.assign(new Error(`${pbox.label} generates ${text === null ? 'a box' : 'text'} that may change the layout (only text in a px-sized leaf, or included in the leaf's measured text, is modeled)`), { code: 'U_LAYOUT_PSEUDO' }); continue; }
        generated[kind] = text;
        // Its own text-autospace (Firefox spaces the generated text by it, whatever the text's): checked by the caller
        // with the text it joins.
        if (c.style['text-autospace'] !== undefined) ownAutospace.add(generated);
      }
    }
    if (deferred) throw deferred;
    return generated.before !== undefined || generated.after !== undefined ? generated : null;
  }
  // Measured bounds of an inline element in one line of fixed text (textMetrics.inline): an outer
  // rectangle it stays inside and an inner one it always covers, from the leaf's content box.
  const sixtyfourths = (value: number, round: (x: number) => number) => div(q(String(round(value * 64))), q(64));
  // A list of {region, outer, inner}: one piece for one line of text, one per width interval of the
  // line layout for wrapping text (none where the element is split across lines).
  function inlineBounds(child: Box, leaf: Box, leafStyle: Styles, leafRow: Row, region: Region, childStyle: Styles = {}) {
    const metrics = leaf.contract?.textMetrics;
    // Checklist D3: text-align moves each line by (content width − line width) × f: 0 at the start, 1/2 centred, 1 at the
    // end (ltr). Where the line does not fit it is start-aligned (CSS Text 3 §6.1), so only widths where it fits count.
    // justify stretches every line but the last, which is start-aligned (text-align-last: auto): only last lines count.
    const justify = String(leafStyle['text-align']) === 'justify' && ['auto', undefined].includes(leafStyle['text-align-last']);
    // rtl (checklist D3): only text of Hebrew letters and spaces, whose visual order is the logical order reversed (no
    // bidi reordering of mixed runs): a piece lies at [line's right edge − end, line's right edge − start]. The factor
    // then moves the line's right edge to the left: 0 at the start (right), 1/2 centred, 1 at the end (left).
    const rtl = leafStyle.direction === 'rtl';
    if (rtl && !/^[\u05D0-\u05EA ]+$/.test(String(metrics?.text ?? ''))) return null;
    const alignFactor = justify ? q(0) : (rtl ? { start: q(0), right: q(0), center: div(q(1), q(2)), left: q(1), end: q(1) } : { start: q(0), left: q(0), center: div(q(1), q(2)), right: q(1), end: q(1) })[String(leafStyle['text-align'])];
    if (!leafRow?.origin || !metrics?.inline || !alignFactor || !['ltr', 'rtl'].includes(leafStyle.direction)) return null;
    if (!(metrics.kind === 'content' && ['nowrap', 'one-line'].includes(leaf.contract!.wrap!)) && metrics.kind !== 'lines') return null;
    const entry = Object.entries(metrics.inline).find(([selector]) => matches(compileSelector(selector), child));
    if (!entry) return null;
    const x = sum(leafRow.origin.inline, leafRow.content!.left);
    // A table cell aligns its lines by vertical-align within its (stretched) content box (measured: middle by default).
    const L = leaf.contract!.font?.lineHeight, align = leaf.tableCell ? leafStyle['vertical-align'] : 'top';
    if (!['top', 'middle', 'bottom'].includes(align) || (align !== 'top' && (!leafRow.block || !L))) return null;
    const contentBlock = leafRow.block && diff(leafRow.block, scalar(['top', 'bottom'].map(side => add(px(leafStyle[`padding-${side}`]), px(leafStyle[`border-${side}`]))).reduce(add, zero)));
    const shift = (lines: number) => align === 'top' ? scalar(zero) : times(diff(contentBlock!, scalar(mul(q(String(L)), q(lines)))), align === 'middle' ? div(q(1), q(2)) : q(1));
    // (A button's text starts below its content box's top by its centring lead, $contentLead.)
    if (leafRow.contentLeadUnknown) return null;
    let y = sum(sum(leafRow.origin.block, leafRow.content!.top), leafRow.contentLead ?? scalar(zero));
    // The inline box's vertical padding and border do not move the line but extend its box (painted and hit) above and
    // below the content area (measured: padding: 4px 0 makes a 19px link 27px tall).
    const vertical = (side: string) => { const v = ['padding', 'border'].map(k => String(childStyle[`${k}-${side}`] ?? '0')); return v.every(x => /^(?:0|\d+(?:\.\d+)?px)$/.test(x)) ? v.map(x => x === '0' ? zero : px(x)).reduce(add, zero) : null; };
    const [padTop, padBottom] = [vertical('top'), vertical('bottom')];
    if (!padTop || !padBottom) return null;
    const rect = (x0: Rational, x1: Rational, y0: Rational, y1: Rational, shift: Expression | null = null) => cmp(x1, x0) > 0 && cmp(y1, y0) > 0 ? { origin: { inline: sum(shift ? sum(x, shift) : x, scalar(x0)), block: sum(y, scalar(y0)) }, inline: scalar(sub(x1, x0)), block: scalar(sub(y1, y0)) } : null;
    const aligned = cmp(alignFactor, zero) !== 0;
    // An aligned line of width [lo, hi]: the outer bound starts where the widest line puts it and ends where the
    // narrowest does; the inner bound the other way round.
    const piece = (b: any, r: Region, width: number[] | undefined) => {
      const lo = aligned ? sixtyfourths(width![0], Math.floor) : zero, hi = aligned ? sixtyfourths(width![1], Math.ceil) : zero, spread = mul(sub(hi, lo), alignFactor);
      if (rtl) {
        // The line's right edge is C·(1 − f) + w·f from the content's left, w in [lo, hi].
        const right = times(leafRow.content!.inline, sub(q(1), alignFactor)), lf = mul(lo, alignFactor), hf = mul(hi, alignFactor);
        return { region: r, outer: rect(sub(lf, sixtyfourths(b.end[1], Math.ceil)), sub(hf, sixtyfourths(b.start[0], Math.floor)), sub(sixtyfourths(b.top[0], Math.floor), padTop), add(sixtyfourths(b.bottom[1], Math.ceil), padBottom), right),
          inner: rect(sub(hf, sixtyfourths(b.end[0], Math.floor)), sub(lf, sixtyfourths(b.start[1], Math.ceil)), sub(sixtyfourths(b.top[1], Math.ceil), padTop), add(sixtyfourths(b.bottom[0], Math.floor), padBottom), right) };
      }
      // (Both bounds are relative to the widest line's position; spread is how much further the narrowest one goes.)
      const outerShift = aligned ? times(diff(leafRow.content!.inline, scalar(hi)), alignFactor) : null;
      return { region: r, outer: rect(sixtyfourths(b.start[0], Math.floor), add(sixtyfourths(b.end[1], Math.ceil), spread), sub(sixtyfourths(b.top[0], Math.floor), padTop), add(sixtyfourths(b.bottom[1], Math.ceil), padBottom), outerShift),
        inner: rect(add(sixtyfourths(b.start[1], Math.ceil), spread), sixtyfourths(b.end[0], Math.floor), sub(sixtyfourths(b.top[1], Math.ceil), padTop), add(sixtyfourths(b.bottom[0], Math.floor), padBottom), outerShift) };
    };
    const fits = (r: Region, width: number[] | undefined) => !aligned ? r : r && clip(r, diff(leafRow.content!.inline, scalar(sixtyfourths(width![1], Math.ceil))));
    const base = y;
    if (metrics.kind === 'content') {
      y = sum(base, shift(1));
      if (aligned && !metrics.lineWidth) return null;
      const r = fits(region, metrics.lineWidth);
      return r ? [piece(entry[1], r, metrics.lineWidth)] : null;
    }
    const content = leafRow.content!.inline, out = [];
    for (const step of entry[1] as any) {
      if (step.split) continue;
      let r = clip(region, diff(content, scalar(sixtyfourths(step.atLeastInlineSize, Math.round))));
      if (r && step.below !== null) r = clip(r, diff(scalar(sixtyfourths(step.below, Math.round)), content), true);
      if (r && align !== 'top' && step.lines === undefined) return null;
      // A justified line that is not the last is stretched: its inline boxes move with the word spacing (no bounds).
      // The line count varies at the line-break widths like the line widths do: only below alignBelow.
      if (r && justify && (step.lines === undefined || step.line !== step.lines - 1)) r = null;
      if (r && justify && step.below !== null) r = step.alignBelow === undefined ? null : clip(r, diff(scalar(sixtyfourths(step.alignBelow, Math.floor)), content), true);
      if (r && aligned && !step.lineWidth) return null;
      if (r) r = fits(r, step.lineWidth);
      // Aligned: only below alignBelow, where no wider layout can apply yet.
      if (r && aligned && step.below !== null) r = step.alignBelow === undefined ? null : clip(r, diff(scalar(sixtyfourths(step.alignBelow, Math.floor)), content), true);
      if (r) { y = sum(base, shift(step.lines ?? 1)); out.push(piece(step, r, step.lineWidth)); }
    }
    return out;
  }
  // The text a box lays out under line-break: strict, checked with strictLineBreakIssue (text.ts): its own and its
  // inline elements' text, its generated text, and the text (or characters) its contract measured; dynamic text by its
  // chars (or printable ASCII with max-length alone). A one-line contract cannot wrap: not checked.
  function strictTextCheck(box: Box) {
    if (box.contract?.wrap === 'one-line') return;
    const [segments, hint] = textSegments(box);
    const issue = strictLineBreakIssue(segments, hint !== undefined ? { characters: String(hint) } : {});
    if (issue) throw new Error(`Unsupported layout property: line-break (strict changes line breaking, which is not modeled: ${box.label}'s text ${issue})`);
  }
  // The text a leaf renders with the inline elements in hidden (display: none) left out, its white space collapsed as
  // in a line (runs keep one space at their edges); null where it is not known (no DOM order, dynamic text, an atomic
  // inline that the text holds as an object).
  function renderedText(box: Box, hidden: Set<Box>) {
    if (!box.runs) return box.inline?.length || box.children?.length ? null : box.textContent ?? null;
    const elements = box.inline?.length ? box.inline : box.children ?? [];
    let out = '';
    for (const [k, run] of box.runs.entries()) {
      if (typeof run === 'number') {
        // Two elements with nothing recorded between them (the HTML adapter records '' where nothing is): whether white
        // space separated them is not known.
        if (typeof box.runs[k - 1] === 'number') return null;
        const child = elements[run];
        if (!child) return null;
        if (hidden.has(child)) continue;
        if (atomicTags.includes(child.tag)) return null;
        const text = renderedText(child, hidden);
        if (text === null) return null;
        out += text;
      } else if (run.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, '') === 'dynamic' || run.includes('\u2026')) return null;
      else out += run;
    }
    return out;
  }
  // A text leaf whose inline elements may be display: none: the contract's text must be the text that is rendered.
  // A text contract measures the text it is given; an element hidden in every state of the region takes its text out
  // of the line (whitespace around it collapses), and one hidden in some states only leaves two texts for one
  // contract. Measured: six ideographs with one in a hidden span, 81px wide, are one 24px line in Chromium, Firefox
  // and WebKit, not the two lines of the six.
  function hiddenInlineText(leaf: Box, hiddenStates: Map<Box, { hidden: boolean; shown: boolean }>) {
    const hidden = [...hiddenStates].filter(([, s]) => s.hidden);
    const measured = leaf.contract?.textMetrics;
    if (!hidden.length || !measured) return;
    const partial = hidden.find(([, s]) => s.shown);
    if (partial) throw Object.assign(new Error(`${partial[0].label} inside ${leaf.label}'s text is display: none in some states and shown in others: one text contract cannot measure both texts`), { code: 'U_LAYOUT_INLINE' });
    const collapse = (text: string) => text.replace(/[\t\n\r ]+/g, ' ').replace(/^ | $/g, '');
    const rendered = renderedText(leaf, new Set(hidden.map(([b]) => b)));
    if (typeof measured.text !== 'string' || rendered === null || collapse(rendered) !== collapse(measured.text))
      throw Object.assign(new Error(`${hidden.map(([b]) => b.label).join(', ')} inside ${leaf.label}'s text is display: none, so its text is not rendered; the text contract measured ${typeof measured.text === 'string' ? JSON.stringify(collapse(measured.text)) : 'a set of strings'}${rendered === null ? ', and the rendered text is not known here' : `, not the rendered ${JSON.stringify(collapse(rendered))}`}`), { code: 'U_LAYOUT_INLINE' });
  }
  // The text a box lays out under text-autospace other than no-autospace (kept by css.ts, inherited), checked with
  // autospaceIssue (text.ts): the pieces of its DOM and generated text, whose order is not known, together; the whole
  // text its contract measured on its own; the characters it measured as dynamic text. The space it inserts widens
  // one-line text too.
  // lang: the block's lang (Chromium spaces punctuation under a Chinese one).
  function autospaceTextCheck(box: Box, lang: string) {
    // In a fragment with no lang, the document's language is not known: it may be Chinese.
    if (!lang && root.tag !== 'html') lang = '<dynamic>';
    const [segments, hint] = textSegments(box, false), metrics = box.contract?.textMetrics;
    const issue = autospaceIssue(segments, { ...(hint !== undefined ? { characters: String(hint) } : {}), lang })
      ?? (typeof metrics?.text === 'string' ? autospaceIssue([metrics.text], { characters: '', lang }) : null)
      ?? (typeof metrics?.characters === 'string' ? autospaceIssue(['…'], { characters: metrics.characters, lang }) : null);
    if (issue) throw new Error(`Unsupported layout property: text-autospace (the space it inserts between ideographs and letters or digits is not modeled: ${box.label}'s text ${issue})`);
  }
  // A box's own and inline elements' text, its generated text and the text (or characters) its contract measured; and
  // the characters of its dynamic text (chars, or printable ASCII with max-length alone).
  function textSegments(box: Box, measured = true) {
    const segments = [], walk = (b: Box) => { if (b.text && b.textContent === undefined) segments.push('…'); if (b.textContent !== undefined) segments.push(String(b.textContent)); for (const kind of ['before', 'after']) if (typeof b.generated?.[kind] === 'string') segments.push(b.generated[kind]); for (const c of [...(b.inline ?? []), ...(b.children ?? [])]) walk(c); };
    walk(box);
    const metrics = box.contract?.textMetrics;
    if (measured) for (const key of ['text', 'characters']) if (typeof metrics?.[key] === 'string') segments.push(metrics[key]);
    return [segments, box.authored?.characters ?? (box.authored?.maxLength !== undefined ? printableASCII : undefined)];
  }
  // Compare the measured atomic positions and text with the DOM order. Keep spaces on either side of an atom:
  // collapse crosses text nodes but stops at a box. A selector must identify exactly one measured box.
  function checkInlineAtomicPositions(leaf: Box, hiddenStates: any) {
    const metrics = leaf.contract?.textMetrics;
    if (!metrics?.inlineAtomicPositions) return;
    const selectors = (Object.entries(metrics.inlineAtomicPositions) as [string, any][]).map(([selector, at]) => ({ selector: compileSelector(selector), at }));
    const atoms = new Map();
    const hidden = new Set([...hiddenStates].filter(([, state]) => state.hidden).map(([child]) => child));
    let content = '';
    const walk = (node: Box) => {
      const children = node.inline?.length ? node.inline : node.children ?? [];
      if (!node.runs || (node.generated && Object.keys(node.generated).length)) return false;
      for (const run of node.runs) {
        if (typeof run === 'string') {
          if (run.includes('\uFFFC')) return false;
          content += run;
          continue;
        }
        const child = children[run];
        if (!child) return false;
        if (hidden.has(child)) continue;
        const hits = selectors.filter(({selector}) => matches(selector, child));
        if (hits.length === 1 && !atoms.has(hits[0])) {
          const at = [...content.replace(/[ \t\n\r\f]+/g, ' ').trimStart()].length;
          atoms.set(hits[0], at);
          content += '\uFFFC';
        } else if (hits.length || atomicTags.includes(child.tag) || !walk(child)) return false;
      }
      return true;
    };
    const expected = [...metrics.text!];
    if (metrics.kind === 'content') {
      for (const {at} of selectors.toSorted((a, b) => a.at - b.at)) expected.splice(at as any, 0, '\uFFFC');
    }
    if (!walk(leaf) || atoms.size !== selectors.length || [...atoms].some(([measure, at]) => measure.at !== at)
      || content.replace(/[ \t\n\r\f]+/g, ' ').trim() !== expected.join(''))
      throw Object.assign(new Error(`${leaf.label}: the measured atomic inline positions or surrounding text differ from the markup`), { code: 'U_LAYOUT_INLINE', box: leaf });
  }
  function inlineContent(leaf: Box, leafStyle: Styles, region: Region, parents: Ancestor[], chain: Paint[], leafRow: null | Row | undefined, hiddenStates: Map<Box, { hidden: boolean; shown: boolean; }> | null | undefined = null) {
    const top = !hiddenStates;
    hiddenStates ??= new Map();
    for (const child of leaf.inline!) for (const state of styles(child, region, parents.map(p => ({ ...p, names: [] })), parents.at(-1)!.style, false, false)) {
      const style = state.style;
      // An inline element under line-break: strict (in Chromium it applies inside the element, whatever the text's
      // value): the whole text is checked.
      if (style['line-break'] === 'strict') strictTextCheck(leaf);
      if (style['text-autospace'] !== undefined) autospaceTextCheck(leaf, leafStyle.$lang);
      const seen = hiddenStates.get(child) ?? { hidden: false, shown: false };
      hiddenStates.set(child, seen);
      if (style.display === 'none') { seen.hidden = true; continue; }
      seen.shown = true;
      // The text is measured as one run under the paragraph's values: an inline element that changes where its lines
      // may break (white-space, text-wrap-mode, word-break, overflow-wrap, hyphens), its writing mode, or how its glyphs
      // are shaped (font-variant, font-stretch, font-kerning, text-rendering, tab-size) changes the lines, which the
      // measured size does not count. Measured in Chromium, Firefox and WebKit (e2e/layout-inline-style-attribute.spec.mjs).
      {
        const same = (key: string, a: any, b: string | undefined) => String(a) === String(b) || (key === 'font-stretch' && [a, b].every(v => ['normal', '100%'].includes(String(v))));
        const changed = inlineRunKeys.filter(key => !same(key, style[key], leafStyle[key]));
        if (changed.length) throw Object.assign(new Error(`${child.label} inside text sets ${changed.map(key => `${key}: ${style[key]}`).join(', ')}, which changes line breaking or shaping inside text measured as one run`), { code: 'U_LAYOUT_INLINE' });
      }
      const generatedText = generatedElsewhere(child, state.region, parents, style);
      if (generatedText) child.generated = generatedText;
      if (generatedText && ownAutospace.has(generatedText)) autospaceTextCheck(leaf, leafStyle.$lang);
      const metrics = leaf.contract?.textMetrics;
      const computedInlineBlock = style.display === 'inline-block';
      // An empty inline-block has no in-flow line, so its baseline is its bottom margin edge.
      const emptyInlineBlock = computedInlineBlock && metrics?.inlineAtomicPositions && child.tag === 'span'
        && !child.text && !(child.children ?? []).length && !(child.inline ?? []).length && !generatedText && !child.absolutePseudo;
      const atomic = atomicTags.includes(child.tag) || emptyInlineBlock;
      if ((style.display !== 'inline' && !emptyInlineBlock) || style.position !== 'static' || style.float !== 'none')
        throw Object.assign(new Error(`${child.label} inside text must stay display: inline and static to keep the text's measured size`), { code: 'U_LAYOUT_INLINE' });
      if (atomic) {
        const measured: any = Object.entries(metrics?.inlineAtomics ?? {}).find(([selector]) => matches(compileSelector(selector), child))?.[1];
        const pxOf = (v: string) => { const m = /^(\d+(?:\.\d+)?)px$/.exec(String(v)); return m ? Number(m[1]) : String(v) === '0' ? 0 : null; };
        const flat = ['top', 'bottom', 'left', 'right'].every(side => ['padding', 'border', 'margin'].every(k => pxOf(style[`${k}-${side}`] ?? '0') === 0 || (k === 'margin' && ['left', 'right'].includes(side) && String(style[`${k}-${side}`]) === 'auto')));
        const sized = measured && pxOf(style['inline-size']) === measured[0] && pxOf(style['block-size']) === measured[1];
        const plain = !emptyInlineBlock || (
          ['inline', 'block'].every(axis => ['auto', '0', '0px'].includes(style[`min-${axis}-size`]) && style[`max-${axis}-size`] === 'none')
          && ['transform', 'translate', 'rotate', 'scale'].every(key => [undefined, 'none'].includes(style[key]))
          && ['visible', 'hidden'].includes(style['overflow-x']) && ['visible', 'hidden'].includes(style['overflow-y'])
          && ['normal', undefined].includes(style['container-type']) && ['visible', undefined].includes(style['content-visibility'])
          && ['auto', undefined].includes(style['aspect-ratio']) && leafStyle.direction === 'ltr'
          && /^[a-zA-Z0-9 .,:!?'-]+$/.test(metrics.text!.replaceAll('\uFFFC', '')));
        if (!(sized && flat && plain && ['baseline', undefined].includes(style['vertical-align'])))
          throw Object.assign(new Error(`${child.label} inside text is an atomic inline box: its width and height change the line, which the text's size does not count${measured ? ` (the text contract measured it ${measured.join(' × ')}px, with no edges, on the baseline; its CSS differs)` : '; measure it with the text contract (inline {atomic: [width, height], at}) or lay it out beside the text (a flex or grid item)'}`), { code: 'U_LAYOUT_INLINE' });
      }
      // vertical-align other than baseline, top or bottom raises or lowers the inline box, and the line box grows to
      // hold it (measured: super, sub, middle, text-top and lengths all change the line's height in Chromium, Firefox
      // and WebKit, by amounts that differ between them). top and bottom with the text's own font change nothing.
      if (!['baseline', 'top', 'bottom'].includes(String(style['vertical-align'] ?? 'baseline'))) throw Object.assign(new Error(`${child.label} inside text has vertical-align: ${style['vertical-align']}, which moves it off the baseline and makes the line taller; the measured text height does not hold`), { code: 'U_LAYOUT_INLINE' });
      // auto margins of inline boxes compute to 0.
      // Horizontal edges add to the line (checklist D3): allowed where the text contract measured them (inline
      // {text, edges}) and they are the ones declared here.
      {
        const edge = (key: string) => { const v = String(style[key] ?? '0'); if (v === 'auto' && key.startsWith('margin')) return 0; if (v === '0') return 0; const m = /^(\d+(?:\.\d+)?)px$/.exec(v); return m ? Number(m[1]) : null; };
        const own = [edge('margin-left'), [edge('border-left'), edge('padding-left')], [edge('padding-right'), edge('border-right')], edge('margin-right')].map(e => Array.isArray(e) ? (e.includes(null) ? null : e[0]! + e[1]!) : e);
        const declared: any = Object.entries(leaf.contract?.textMetrics?.inlineEdges ?? {}).find(([selector]) => matches(compileSelector(selector), child))?.[1];
        const firstKey = ['margin-left', 'border-left', 'padding-left', 'padding-right', 'border-right', 'margin-right'].find(key => !['0', '0px', ...(key.startsWith('margin') ? ['auto'] : [])].includes(String(style[key])));
        if (firstKey && !(declared && own.every((v, i) => v !== null && Math.abs(v - declared[i]) < 1e-9))) throw Object.assign(new Error(`${child.label} inside text has horizontal ${firstKey}; inline box edges change the measured text${declared ? ` (the text contract measured edges ${declared.join(', ')}px, not these)` : ' (measure them with the text contract: inline {text, edges})'}`), { code: 'U_LAYOUT_INLINE' });
        if (!firstKey && declared && declared.some((v: any) => v)) throw Object.assign(new Error(`${child.label}: the text contract measured inline edges ${declared.join(', ')}px that its CSS does not declare`), { code: 'U_LAYOUT_INLINE' });
      }
      // Another weight of the same font (checklist D3) where the text contract measured that run (inline {text, weight}).
      {
        const changed = fontKeys.filter(key => style[key] !== leafStyle[key]);
        const weightOf = (v: any) => v === 'normal' ? 400 : v === 'bold' ? 700 : /^\d+$/.test(String(v)) ? Number(v) : null;
        const measuredWeight = Object.entries(leaf.contract?.textMetrics?.inlineWeights ?? {}).find(([selector]) => matches(compileSelector(selector), child))?.[1];
        const weighted = changed.length === 1 && changed[0] === 'font-weight' && measuredWeight !== undefined && weightOf(style['font-weight']) === measuredWeight;
        if (leaf.contract?.textMetrics && changed.length && !weighted) throw Object.assign(new Error(`${child.label} changes the font inside text measured as one run${changed.length === 1 && changed[0] === 'font-weight' ? ' (measure its weight with the text contract: inline {text, weight})' : ''}`), { code: 'U_LAYOUT_INLINE' });
        if (measuredWeight !== undefined && !weighted && !changed.length) throw Object.assign(new Error(`${child.label}: the text contract measured it in weight ${measuredWeight}, which its CSS does not set`), { code: 'U_LAYOUT_INLINE' });
      }
      // Sizes, vertical margins and aspect-ratio do not apply to a non-replaced inline box (CSS 2.2 §10.3.1, §10.6.1;
      // measured: width, height, min/max-width, margin-top and aspect-ratio on a span change no pixel), nor do
      // transforms (CSS Transforms 1 §1: only block-level and atomic inline boxes are transformable; measured too).
      if (!atomic && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === child.path)) {
        const initial: Record<string, any> = { 'inline-size': ['auto'], 'block-size': ['auto'], 'min-inline-size': ['auto', '0', '0px'], 'min-block-size': ['auto', '0', '0px'], 'max-inline-size': ['none'], 'max-block-size': ['none'], 'margin-top': ['0', '0px', 'auto'], 'margin-bottom': ['0', '0px', 'auto'], 'aspect-ratio': ['auto'], transform: ['none'], translate: ['none'], rotate: ['none'], scale: ['none'] };
        // The style stage already drops aspect-ratio on an inline box (css.ts, reason aspect-ratio): it reads auto here.
        const droppedRatio = droppedOf(style, 'aspect-ratio').some((d: { property: string; value: string; reason: string; where: string }) => d.where === 'inline');
        const written = Object.keys(initial).filter(key => style.$sources?.[key] && (!initial[key].includes(String(style[key])) || (key === 'aspect-ratio' && droppedRatio)));
        if (written.length) layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: child.label, path: child.path, properties: written,
          css: written.map(key => ({ property: key, file: style.$sources[key].file, line: style.$sources[key].line, selector: style.$sources[key].selector })),
          message: `${child.label}: ${written.join(', ')} ${written.length === 1 ? 'has' : 'have'} no effect (it is display: inline, a box that flows in the line: ${written.every(key => ['transform', 'translate', 'rotate', 'scale'].includes(key)) ? 'transforms do not apply' : written.some(key => ['transform', 'translate', 'rotate', 'scale'].includes(key)) ? 'sizes, vertical margins and transforms do not apply' : 'sizes and vertical margins do not apply'}). Use display: inline-block (or block) to ${written.every(key => ['transform', 'translate', 'rotate', 'scale'].includes(key)) ? 'transform' : 'size'} it`, ...ranges(state.region) });
      }
      const own = [...chain, paintFacts(style)];
      geometry.push({ box: child, path: child.path, region: state.region, origin: null, inline: null, block: null, position: 'static', inlineFlow: true,
        borders: { left: zero, right: zero, top: zero, bottom: zero }, overflow: 'visible', overflowValue: 'visible', painted: paints(style), paint: paintFacts(style), chain: own, parentText: leaf.path,
        ...(leafRow ? { bounds: inlineBounds(child, leaf, leafStyle, leafRow, state.region, style) ?? undefined } : {}) });
      const nested = child.inline ?? child.children;
      if (nested?.length) inlineContent({ ...child, inline: nested, contract: leaf.contract }, style, state.region, [...parents, { box: child, style }], own, null, hiddenStates);
    }
    if (top) {
      checkInlineAtomicPositions(leaf, hiddenStates);
      hiddenInlineText(leaf, hiddenStates);
    }
  }
  const focusState = new Set(['focus', 'focus-visible', 'focus-within']), hoverState = new Set(['hover']);
  const focusableBox = (box: Box) => box.focusable === true || box.tabIndex! >= 0 || (['button', 'select', 'textarea'].includes(box.tag) && box.focusable !== false) || (box.tag === 'input' && box.focusable !== false && box.inputType !== 'hidden');
  // A :focus rule that moves an absolutely positioned box by its insets: where the focused box lands (stateGeometry
  // rules; accessibility checks only). Any other focused inset change is not modeled.
  function focusMove(box: Box, style: Styles, focused: Styles, available: Available, inline: Expression, blockSize: Expression | null, parents: Ancestor[]) {
    const moved = ['left', 'right', 'top', 'bottom'].some(key => focused[key] !== style[key]), turned = focused.transform !== style.transform;
    if (!moved && !turned) return {};
    if (moved && style.position !== 'absolute') throw Object.assign(new Error(`${box.label}: a :focus rule changes the insets of a box that is not absolutely positioned`), { code: 'U_LAYOUT_SELECTOR' });
    // The focused box: placed by its focused insets, then painted through its focused transform.
    const painted = scaled(focused, resolvedOrigin(focused, available, inline, blockSize, parents), inline, blockSize);
    return painted.origin ? { origin: painted.origin, inline: painted.inline, block: painted.block } : { originUnknown: true };
  }
  // Justify alignment is modeled as the default (stretch / start) only: where it applies — a grid container's items,
  // a grid item, an absolute box — any other value is Unknown; on a flex item or container it does nothing.
  // (Checked before the box's content is laid out: such a box is as wide as its content, not as the space it is given.)
  function refuseJustify(box: Box, style: Styles, available: Available, parents: Ancestor[]) {
    const parentStyle = parents.at(-1)?.style, aligned = (value: string | undefined) => !['auto', 'normal', 'stretch', 'legacy'].includes(String(value ?? 'auto'));
    const ownSelf = aligned(style['justify-self']), fromItems = String(style['justify-self'] ?? 'auto') === 'auto' && aligned(parentStyle?.['justify-items']);
    const where = style.position === 'absolute' ? 'an absolute box' : ['grid', 'inline-grid'].includes(parentStyle?.display!) ? 'a grid item' : null;
    if (where && (ownSelf || fromItems) && !available.justifyHandled) throw Object.assign(new Error(`${box.label}: justify alignment ${ownSelf ? `justify-self: ${style['justify-self']}` : `justify-items: ${parentStyle!['justify-items']} (from its parent)`} of ${where} is not modeled`), { code: 'U_LAYOUT_CSS', box });
  }
  // finish moves the descendants of an aligned box whose height is its content's (deferredAligns), of an rtl box and of
  // a transformed one, once the box itself is laid out. Where a later part of the box is Unknown, finish never ran and
  // the descendants laid out before that part are still where they were measured: their positions are withheld there.
  // (Their sizes do not depend on the move. A fixed box, and an absolute box whose containing block is outside, are not moved.)
  function withholdUnmoved(box: Box, regions: Region[], finished: Sized[]) {
    // (A row that reaches past the unmoved part is withheld whole.)
    const unmoved = finished.reduce((rest: Region[], result) => rest.flatMap(region => subtract(region, result.region)), regions);
    if (!unmoved.length) return;
    const inside = (path: string, region: Region | undefined) => isDescendant(box.path, path) && region && unmoved.some(r => intersectRegions(region, r));
    const rows = geometry.slice(box.$starts!.geometry).filter(row => inside(row.path, row.region));
    const stays = rows.filter(row => row.fixed || (row.position === 'absolute' && row.containingPath && !isDescendant(box.path, row.containingPath) && row.containingPath !== box.path));
    // (Only where it is out of flow: the same box may be in flow, and moved, at other widths.)
    const kept = (path: string, region: Region) => stays.some(s => (path === s.path || isDescendant(s.path, path)) && !subtract(region, s.region!).length);
    for (const row of rows) if (!kept(row.path, row.region!)) {
      row.origin = null; row.clipOrigin = null;
      if (row.focusStates) row.focusStates = row.focusStates.map((state: FocusState) => state.origin ? (({ origin, inline, block, ...rest }) => ({ ...rest, originUnknown: true }))(state) : state);
      if (row.bounds) row.bounds = null;
    }
    for (const row of sizes.slice(box.$starts!.sizes)) if (row.$shown && inside(row.path, row.$shown.region) && !kept(row.path, row.$shown.region)) {
      row.$shown = { ...row.$shown, origin: null };
      delete row.rect;
    }
  }
  function finish(box: Box, style: Styles, region: Region, inline: Expression, contentInline: Expression, blockSize: null | Expression, contentBlock: Expression | null, available: Available, parents: Ancestor[], emit: boolean) {
    const contract = box.contract ?? {};
    // WebKit draws a button that keeps its native look (appearance other than none, and no author background-color,
    // background-image, border width, style or color) as a native push button: on macOS its border box is at least 15px
    // tall, whatever its height, display (block, flex, grid) or font; no floor on its width (measured,
    // e2e/layout-button-centre.spec.mjs). Those declarations drop the look whatever their value (none, 0, transparent,
    // the UA's own); so do background-position/-size/-clip/-origin/-attachment, border-radius and border-image, which
    // are not read here (still Unknown); border-spacing, border-collapse, background-repeat, background-blend-mode,
    // outline, box-shadow, color, padding and font do not (measured in WebKit). Linux WebKit is not measured: the macOS
    // floor is assumed. Not modeled: Unknown in a WebKit profile where its final height may be below it (judged in the
    // pass that reports; a measuring pass's content height is not the final one).
    if (uaEngine === 'webkit' && !box.pseudo && buttonLikeBox(box) && style.appearance !== 'none' && !nativeLookDropped(style)
      && emit && (!blockSize || clip(region, diff(scalar(15), blockSize), true))) {
      // What was already recorded for its content, and every error and warning on it or its content (an overflow of
      // the height it does not have), depends on that height: dropped, not reported with the Unknown.
      dropSubtree(box);
      throw Object.assign(new Error(`${box.label}: it keeps WebKit's native button look (appearance ${style.appearance}, no author background or border), which on macOS is at least 15px tall whatever its height, and its height here may be less; that is not modeled. Give it a background or border, or appearance: none`), { code: 'U_LAYOUT_BROWSER' });
    }
    {
      const vh = style['block-size'] === 'auto' && style.position !== 'absolute' && /^(\d+(?:\.\d+)?)vh$/.exec(String(style['max-block-size']));
      if (vh && blockSize) {
        const measured = style['box-sizing'] === 'border-box' ? blockSize : contentBlock;
        if (!measured || clip(region, diff(measured, times(height, div(q(vh[1]), q(100)))), true)) throw Object.assign(new Error(`${box.label}: max-height ${style['max-block-size']} may cap its height in this viewport range; that clamp is not modeled`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
      }
    }
    refuseJustify(box, style, available, parents);
    // An absolute box against a positioned ancestor or the initial containing block (not a fixed box: the viewport).
    const hangsOut = Boolean(available.containingBlock && available.containingBlock.path !== 'viewport');
    if (emit) {
      const self = [...parents, { box, style }];
      const offered = (axis: string) => () => parents.length ? [...trackProperties(axis).map(property => fact(parents.at(-1)!.box, parents.at(-1)!.style, property)),
        fact(box, style, axis === 'inline' ? 'grid-column' : 'grid-row'), ...sizeChain(parents, axis, { hostInset: options.hostInset })] : [{ kind: 'viewport', axis }];
      const own = (axis: string) => sizeProperties(axis).filter(property => style.$sources[property] || property === (axis === 'inline' ? 'inline-size' : 'block-size')).map(property => fact(box, style, property));
      const item = (axis: string) => () => explanation(offered(axis)(), own(axis));
      const content = (axis: string, property: string) => () => explanation(sizeChain(self, axis, { hostInset: options.hostInset }), [contractFact(box, property)]);
      // An end margin may stick out of the area: it creates no overflow and hides nothing (measured), so the fit check
      // is start margin + border box against the area.
      // (The end margin may stick out; a negative one does not narrow the box's room.) A justified grid item is solved
      // at its own width, so its fit is checked against its area (fitArea): at center or end it overflows the area as at start.
      // At center or end the end margin may not stick out either (fitStartsInside): moving the box back by it puts its start
      // outside the area (measured: 100px + margin-right 20px at end of a 100px column is at -20 in all three browsers).
      // An absolute box wider than its containing block (a 430px popover under a 150px menu item) hangs out of it: that
      // hides nothing by itself; where it hangs out is judged by its consequences (judgeOverhangs), as on the block axis.
      if (!hangsOut) obligation(available.marginEnd && cmp(available.marginEnd.inline, zero) > 0 && !available.fitStartsInside ? sum(available.fitArea ?? available.inline, scalar(available.marginEnd.inline)) : available.fitArea ?? available.inline, inline, box, region, 'E_LAYOUT_ITEM_SIZE', 'inline', available.fitInline !== false, item('inline'));
      // A text domain reports how many characters still fit at the witness.
      const domain = contract.textMetrics?.kind === 'domain' ? (offeredInline: Rational) => ({ text: { maxLength: contract.textMetrics!.maxLength, fitsUpTo: fittingLength(contract.textMetrics!, offeredInline), widest: contract.textMetrics!.widest } }) : undefined;
      // A one-line text cut with an ellipsis (text-overflow: ellipsis, overflow hidden or clip, nowrap) is intended
      // truncation: where the text needs more than the box, it is a warning, not a content violation.
      const ellipsis = style['text-overflow'] === 'ellipsis' && ['hidden', 'clip'].includes(style['overflow-x']) && ['nowrap', 'pre'].includes(style['white-space']) && box.text;
      if (ellipsis && contract.minInlineSize !== undefined && emit) {
        const cut = clip(region, diff(scalar(contract.minInlineSize), contentInline), true);
        if (cut && !layoutWarnings.some(w => w.code === 'W_LAYOUT_TRUNCATED' && w.path === box.path)) { const p = sample(cut); layoutWarnings.push({ code: 'W_LAYOUT_TRUNCATED', severity: 'warning', box: box.label, path: box.path,
          message: `${box.label} is cut with an ellipsis: its text needs ${number(q(String(contract.minInlineSize)))}px but the box offers ${number(evaluate(contentInline, p))}px at viewport ${number(p.x)}px (keep the full text available, e.g. in its accessible name or the page it links to)`, ...ranges(cut) }); }
      }
      // Where a browser's min-content may be less than minInlineSize (intrinsicLow), the text surely overflows only a box
      // narrower than the least; between the two it is Unknown.
      const leastInline = contract.intrinsicLow?.minInlineSize;
      if (contract.minInlineSize !== undefined && !visuallyHiddenStyle(style)) {
        const enforced = (contract.overflow ?? 'fit') === 'fit' && !ellipsis;
        if (leastInline !== undefined && leastInline < contract.minInlineSize && enforced) {
          const unsure = clip(region, diff(scalar(contract.minInlineSize), contentInline), true);
          if (unsure && !clip(unsure, diff(scalar(leastInline), contentInline), true)) diagnostics.push({ code: 'U_LAYOUT_INTRINSIC', severity: 'unknown', box: box.label, path: box.path, source: box.source, axis: 'inline',
            message: `${box.label} is narrower than its text's min-content width as the model bounds it (${number(q(String(contract.minInlineSize)))}px) but not narrower than the least a browser may take (${number(q(String(leastInline)))}px): whether the text overflows is not known`, ...ranges(unsure) });
        }
        obligation(contentInline, scalar(leastInline !== undefined && enforced ? leastInline : contract.minInlineSize), box, region, 'E_LAYOUT_CONTENT', 'inline', enforced, content('inline', 'minInlineSize'), domain);
      }
      if (block) {
        // The document root may be taller than the viewport when the viewport scrolls (html overflow-y not hidden/clip):
        // that is an ordinary long page. With overflow-y visible and a classic scrollbar profile the scrollbar would
        // appear and narrow the page, which is not laid out, so the root is still required to fit there. A hidden or
        // clipped root cannot scroll: content below the viewport is unreachable (the obligation stays).
        // The page also passes the viewport where the content of html or body passes it (pageFlow: their box keeps the
        // viewport's height, html, body { height: 100% }, and the rest is scrolled to): pagePasses, where a recorded
        // bottom passes it (an unknown one, anywhere it is recorded); pageHolds, whether each recorded bottom fits somewhere.
        // A fragment root (pageContent: the HTML adapter's input without <html>) is the content of a default document's
        // body, which grows with it under an html whose overflow is visible: the viewport scrolls past it the same way,
        // whatever the root's own overflow (measured in three browsers, e2e/layout-fragment-page.spec.mjs). That is laid
        // out where the scrollbars option declares the platform's scrollbar (overlay: the page scroll; classic: Unknown,
        // the scrollbar narrows the page); without it the root is held to the host's height as before (a component's).
        const fragmentPage = Boolean(box.pageContent) && !box.documentRoot && available.root && !parents.length && scrollbarProfile !== undefined;
        const pageRoot = (box.documentRoot || fragmentPage) && available.root && available.block;
        const pieces = pageRoot ? pageExtents.map(p => ({ ...p, region: intersect(region, p.region) })).filter(p => p.region) : [];
        const pagePasses = pieces.some(p => !p.extent || clip(p.region, diff(p.extent, available.block!), true));
        const pageHolds = pieces.every(p => p.extent && clip(p.region, diff(available.block!, p.extent)));
        const rootPasses = pageRoot && (Boolean(clip(region, diff(blockSize!, available.block!), true)) || pagePasses);
        // Where this frame's page fits, overflows, or ends where it is not known (viewportFrames).
        if (pageRoot && available.$rootFrame) {
          const record = available.$rootFrame;
          const unknownEnd = disjoint(blockSize ? pieces.filter(p => !p.extent).map(p => p.region) : [region]);
          const over = minus(disjoint(blockSize ? [clip(region, diff(blockSize, available.block!), true), ...pieces.filter(p => p.extent).map(p => clip(p.region, diff(p.extent, available.block!), true))].filter(Boolean) : []), unknownEnd);
          record.undecided.push(...unknownEnd);
          record.overflows.push(...over);
          record.fits.push(...minus([region], [...unknownEnd, ...over]));
        }
        if (pageRoot && blockSize && relayout === undefined && !options.$animationFrame) {
          const overflows = rootPasses, fits = Boolean(clip(region, diff(available.block!, blockSize))) && pageHolds;
          pageScroll = { fits: (pageScroll?.fits ?? false) || fits, overflows: (pageScroll?.overflows ?? false) || overflows, stable: !fragmentPage && (String(style['scrollbar-gutter']).startsWith('stable') || ['scroll', 'hidden', 'clip'].includes(style['overflow-y'])) };
        }
        // The html of a fragment is the UA's: overflow-y visible (the root's own overflow-y is not the viewport's).
        const viewportOverflow = fragmentPage ? 'visible' : style['overflow-y'];
        const viewportScrolls = (box.documentRoot || fragmentPage) && available.root && !['hidden', 'clip'].includes(viewportOverflow) && (['auto', 'scroll'].includes(viewportOverflow) || (scrollbarProfile !== undefined && !(scrollbarProfile.inlineSize > 0)));
        // Without a scrollbar profile, a root taller than the viewport scrolls with a platform scrollbar of unknown width.
        if (rootPasses && !['hidden', 'clip', 'auto', 'scroll'].includes(viewportOverflow) && scrollbarProfile === undefined)
          throw Object.assign(new Error(`${box.label} is taller than the viewport, so the viewport scrolls: declare scrollbar profiles (the scrollbars option) for the platforms the page is checked on`), { code: 'U_LAYOUT_SCROLLBAR' });
        // With a classic scrollbar and overflow-y visible, a long page scrolls too (the root's visible is the viewport's
        // auto), and the scrollbar narrows it; that narrowing is laid out only for an explicit auto or scroll, so a
        // root taller than the viewport here is Unknown, not a violation (the page does scroll in a browser).
        if (rootPasses && !['hidden', 'clip', 'auto', 'scroll'].includes(viewportOverflow) && scrollbarProfile?.inlineSize! > 0)
          throw Object.assign(new Error(fragmentPage
            ? `${box.label} is taller than the viewport, so the viewport scrolls and its ${scrollbarProfile.name ?? 'classic'} scrollbar (${scrollbarProfile.inlineSize}px) narrows the page; a fragment has no html to set overflow-y on: pass the whole document with html { overflow-y: auto } (or scroll) to lay that out`
            : `${box.label} is taller than the viewport, so the viewport scrolls and its ${scrollbarProfile!.name ?? 'classic'} scrollbar (${scrollbarProfile!.inlineSize}px) narrows the page; that is laid out when html sets overflow-y: auto or scroll (the same in a browser)`), { code: 'U_LAYOUT_SCROLLBAR' });
        // An absolute box taller than its containing block (a dropdown under a short field) hangs out of it: that hides
        // nothing by itself (clipping and page overflow are checked on their own), so there is no block-size obligation
        // against a positioned ancestor or the initial containing block. A fixed box taller than the viewport keeps it.
        if (available.block && !hangsOut) {
          obligation(available.marginEnd ? sum(available.block, scalar(available.marginEnd.block)) : available.block, blockSize!, box, region, 'E_LAYOUT_ITEM_SIZE', 'block', available.fitBlock !== false && !viewportScrolls, item('block'));
          // Waived only because the viewport scrolls: the page scroll, which moves no box at scroll position 0.
          if (viewportScrolls && available.fitBlock !== false) checks.at(-1).pageScroll = true;
        }
        if (contract.minBlockSize !== undefined && !visuallyHiddenStyle(style)) (box.tableCell && (contract.overflowBlock ?? 'fit') === 'fit' ? cellGrows : obligation)(contentBlock!, scalar(contract.minBlockSize), box, region, 'E_LAYOUT_CONTENT', 'block', (contract.overflowBlock ?? 'fit') === 'fit', content('block', 'minBlockSize'));
      }
      let positioned;
      if (style.position === 'absolute') {
        const containing = available.containingBlock;
        if (!containing || !blockSize) throw new Error('Absolute box has no independently resolved local containing block');
        // The static position (available.staticOrigin, page coordinates) on an axis whose insets are both auto, relative to
        // the containing block's origin.
        // (The static position not known in the pass that reports: Unknown; in a measuring pass, no position yet.)
        if (available.staticOrigin === null && staticAxis(style) && emit) throw new Error(`${box.label}: its static position (both insets of an axis auto) is not known: the position of its flex container is not known`);
        const staticRelative = available.staticOrigin && containing.origin ? { inline: diff(available.staticOrigin.inline, containing.origin.inline), block: diff(available.staticOrigin.block, containing.origin.block) } : undefined;
        const origin = available.staticOrigin === null && staticAxis(style) ? null : absoluteOrigin(style, containing, {inline, block:blockSize}, staticRelative);
        // Clipping and overhang cut the painted box: with a transform (modeled only for the accessibility and integrity
        // checks) that is the layout box translated, then scaled about its centre. An arbitrary rotation leaves no
        // axis-aligned painted box: against a containing block that clips, whether it is cut off is not known; against
        // one that does not, the overhang is judged on the layout box as before (what it covers is the accessibility
        // check's circumscribed rectangle).
        const painted = origin && style.transform !== 'none' ? scaled(style, translated(style, origin, {inline, block:blockSize}), inline, blockSize) : null;
        if (painted && !painted.origin && containing.clips && (containing.clips.x || containing.clips.y) && emit) throw Object.assign(new Error(`${box.label}: transform ${style.transform} leaves no axis-aligned painted box, so whether its containing block cuts it off is not known`), { code: 'U_LAYOUT_CSS', box });
        const shown = painted?.origin ? painted : {origin, inline, block:blockSize};
        if (shown.origin) for (const [axis, dimension] of [['inline',shown.inline],['block',shown.block]]) {
          // Against a containing block that clips on this axis, reaching past it is the box being cut off.
          const cut = containing.clips && containing.clips[axis === 'inline' ? 'x' : 'y'];
          if (cut) {
            obligation(shown.origin[axis], scalar(0), box, region, 'E_LAYOUT_ABSOLUTE_CLIPPED', axis);
            obligation(containing[axis], sum(shown.origin[axis],dimension), box, region, 'E_LAYOUT_ABSOLUTE_CLIPPED', axis);
            continue;
          }
          // Hanging out of a containing block that does not clip it is an authored overlay; the consequences (an ancestor
          // that clips or scrolls it, the page) are judged once the layout is done (judgeOverhangs).
          if (!emit) continue;
          // A hidden box off the start edge has no content of its own to reach. Its visible descendants are checked separately.
          const start = style.visibility === 'hidden' ? null : clip(region, diff(scalar(0), shown.origin[axis]), true);
          for (const [side, failed] of [['start', start], ['end', clip(region, diff(sum(shown.origin[axis], dimension), containing[axis]), true)]])
            if (failed) overhangs.push({ box, path: box.path, axis, side, region: failed, containingPath: containing.path, containingLabel: parents.find((p: Ancestor) => p.box?.path === containing.path)?.box.label ?? (containing.path === 'initial' ? 'the initial containing block' : containing.path) });
        }
        if (origin) positioned = {origin:{inline:affine(origin.inline),block:affine(origin.block)},containingBlock:{path:containing.path,inline:affine(containing.inline),block:affine(containing.block)}};
      }
      const origin=resolvedOrigin(style,available,inline,blockSize,parents);
      // The descendants were laid out from the start edge (deferAlign): move them by the alignment offset, or withhold
      // their positions where the height stays unknown.
      if (box.$starts && deferredAligns.get(available)?.some((r: Region) => intersectRegions(r, region))) {
        const delta = origin && blockSize ? times(diff(available.block!, blockSize), available.alignBlock!) : null;
        const inside = (row: Row) => isDescendant(box.path, row.path) && intersectRegions(row.region ?? row.$shown?.region, region);
        // A fixed box (against the viewport) and an absolute box whose containing block is outside stay where they are.
        const stays = geometry.slice(box.$starts.geometry).filter(row => inside(row) && (row.fixed || (row.position === 'absolute' && row.containingPath && !isDescendant(box.path, row.containingPath) && row.containingPath !== box.path))).map(row => row.path);
        const kept = (path: string) => stays.some(p => path === p || isDescendant(p, path));
        const shift = (o: Axes | null) => o ? (delta ? { inline: o.inline, block: sum(o.block, delta) } : null) : o;
        for (const row of geometry.slice(box.$starts.geometry).filter(row => inside(row) && !kept(row.path))) {
          row.origin = shift(row.origin); row.clipOrigin = shift(row.clipOrigin!);
          // A focused position (a :focus rule that moves it) was placed from the start edge too; unknown with the height.
          if (row.focusStates) row.focusStates = row.focusStates.map((state: FocusState) => !state.origin ? state : delta ? { ...state, origin: shift(state.origin) } : (({ origin, inline, block, ...rest }) => ({ ...rest, originUnknown: true }))(state));
          if (row.bounds) row.bounds = delta ? row.bounds.map((piece: any) => ({ ...piece, outer: piece.outer && { ...piece.outer, origin: shift(piece.outer.origin) }, inner: piece.inner && { ...piece.inner, origin: shift(piece.inner.origin) } })) : null;
        }
        for (const row of sizes.slice(box.$starts.sizes).filter(row => row.$shown && isDescendant(box.path, row.path) && intersectRegions(row.$shown.region, region) && !kept(row.path))) {
          row.$shown = { ...row.$shown, origin: shift(row.$shown.origin) };
          if (row.rect) { if (row.$shown.origin) row.rect = { ...row.rect, blockStart: affine(row.$shown.origin.block) }; else delete row.rect; }
        }
      }
      const overflowValue=[style['overflow-x'],style['overflow-y']].find(v=>v!=='visible') ?? 'visible';
      // A box's own overflow clips its content, not its border box.
      const unscaledOrigin = origin ?? resolvedOrigin({...style,'overflow-x':'visible','overflow-y':'visible'},available,inline,blockSize,parents);
      const painted = scaled(style, unscaledOrigin, inline, blockSize), ownOrigin = painted.origin;
      // Inside an overflow: clip box positions are exact but parts may be clipped away: the other rules see no
      // position (as before), focus-clipped reads clipOrigin.
      const underClip = clipChain(parents, style).some((p: Ancestor) => p.clipScope);
      // The nearest position: fixed box at or above this one: the overflow of its ancestors does not clip this box.
      const fixedFrom = style.$fixed ? box.path : parents.findLast((p: Ancestor) => p.style?.$fixed)?.box?.path;
      // Sticky inside an overflow: hidden box (a scroll container nobody scrolls): it sticks to that box, not to the page,
      // so it never sticks; at the initial scroll position it is where the flow puts it (a warning, laid out as relative).
      // overflow-x: clip with overflow-y visible is not a scroll container (CSS Overflow 3): a sticky box inside still
      // sticks to the page, and a horizontal clip does not cut its vertical sticking.
      const xClipOnly = (p: Ancestor) => p.style && p.style['overflow-x'] === 'clip' && p.style['overflow-y'] === 'visible';
      const scrolling = (p: Ancestor) => p.style && !xClipOnly(p) && ['overflow-x', 'overflow-y'].some(key => p.style[key] !== 'visible');
      const scroller = [...parents].reverse().find(scrolling);
      // A scroll container nobody scrolls vertically: overflow hidden, or overflow-x auto/scroll (so y computes to auto)
      // with a content-sized block size. A top/bottom sticky box sticks to it, which does not move, so it never sticks
      // to the page; at the initial scroll position it is where the flow puts it (a warning, laid out as relative).
      // A sticky left/right box (a sticky first column) does stick inside a horizontal scroller: not judged here.
      const stillY = (p: any) => ['overflow-x', 'overflow-y'].every(key => p.style[key] === 'hidden')
        || (['auto', 'scroll'].includes(p.style['overflow-x']) && ['visible', 'auto', 'hidden'].includes(p.style['overflow-y']) && p.style['block-size'] === 'auto' && ['none', undefined].includes(p.style['max-block-size']) && p.style['overflow-y'] !== 'scroll');
      const horizontalStick = ['left', 'right'].some(side => style[side] !== undefined && style[side] !== 'auto');
      if (style.$sticky && scroller && !horizontalStick && stillY(scroller) && !parents.some((p) => p !== scroller && scrolling(p))) {
        const how = ['overflow-x', 'overflow-y'].every(key => scroller.style[key] === 'hidden') ? 'overflow: hidden' : `overflow-x: ${scroller.style['overflow-x']} (so its overflow-y is auto) and no height of its own`;
        if (!layoutWarnings.some(w => w.code === 'W_LAYOUT_STICKY_SCROLLER' && w.path === box.path)) layoutWarnings.push({ code: 'W_LAYOUT_STICKY_SCROLLER', severity: 'warning', box: box.label, path: box.path, scroller: scroller.box.label,
          message: `${box.label} is position: sticky inside ${scroller.box.label}, which has ${how}: it sticks to that box, which does not scroll vertically, so it never sticks to the page. Use overflow-x: clip on the ancestor (not a scroll container), or move the sticky box out of it`, ...ranges(region) });
        style = { ...style, $sticky: false } as any;
      }
      if (style.$sticky && parents.some((p) => (p.clipped || p.clipScope || scrolling(p)) && !xClipOnly(p))) throw Object.assign(new Error(`${box.label} is position: sticky inside a scrolling or clipping ancestor, which it would stick to`), { code: 'U_LAYOUT_CSS' });
      // @starting-style (checklist A1): a starting value that lays out, of a property this box transitions, eases from it
      // to the settled value when the box appears — a two-keyframe animation from the starting values (the settled
      // values are the implicit 100%). Untransitioned starting values are never drawn.
      if (startingRules.length && !box.pseudo) {
        const won = new Map(), rankCmp = (a: any[], b: any) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
        for (const rule of startingRules) {
          if (rule.contexts?.length) continue; // conditional starting rules: not modeled here (Unknown below)
          const hit = rule.selectors.filter((sel: Selector) => matches(sel, box, new Set())).sort((a: any, b: any) => rankCmp(b.specificity, a.specificity))[0];
          if (!hit) continue;
          for (const d of rule.declarations) { const prior = won.get(d.property); const rank = [d.important ? 1 : 0, ...hit.specificity, rule.order]; if (!prior || rankCmp(rank, prior.rank) > 0) won.set(d.property, { ...d, rank, rule }); }
        }
        if (startingRules.some((rule: Rule) => rule.contexts?.length && rule.selectors.some((sel: Selector) => matches(sel, box, new Set())))) throw Object.assign(new Error(`${box.label} has a @starting-style rule inside a conditional rule, which is not modeled`), { code: 'U_LAYOUT_CSS' });
        const transitions = transitionsOf(style), seconds = (v: string) => { const m = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(m?s)$/.exec(String(v)); return m ? Number(m[1]) / (m[2] === 'ms' ? 1000 : 1) : 0; };
        const covering = (property: string) => transitions.findLast((t: TrackDefinition) => (t.property === 'all' || t.property === property || property.startsWith(`${t.property}-`)) );
        const groups = new Map();
        for (const [property, d] of won) {
          const t = covering(property);
          if (!t || !(seconds(t.duration) > 0)) continue;
          const key = `${t.duration}|${t.easing}`;
          if (!groups.has(key)) groups.set(key, { t, layout: [] });
          groups.get(key).layout.push(`${property}:${d.value}`);
        }
        for (const { t, layout } of groups.values()) {
          const name = `@starting-style of ${box.label} (${t.duration} ${t.easing})`;
          keyframeFrames.set(name, [{ offset: 0, props: {}, layout: layout.join(';') }]);
          animated.push({ box, region, name, position: style.position, duration: t.duration, count: '1', direction: 'normal', easing: t.easing, style });
        }
      }
      // Each animation of the list (animationsOf repeats the longhand lists to the names).
      // A scroll-driven animation (scroll() / view()) runs with the scroll position whatever its duration.
      for (const a of animationsOf(style)) { const scrollDriven = /^(?:scroll|view)\(/.test(a.timeline); if (a.playState !== 'paused' && (scrollDriven || !/^-?0+(?:\.0+)?m?s$/.test(a.duration)) && keyframeFrames.get(a.name)?.some((frame: any) => frame.layout)) animated.push({ box, region, name: a.name, position: style.position, duration: a.duration, count: a.count, direction: a.direction, easing: a.easing, delay: a.delay, fill: a.fill, scrollDriven, style }); }
      // A bar fixed to the bottom edge under viewport-fit=cover: its content must clear the bottom safe area (the home
      // indicator), so its bottom padding has to be at least that inset (env(safe-area-inset-bottom)).
      if (style.$fixed && cover && options.safeArea?.bottom! > 0 && ['0', '0px'].includes(style.bottom) && (box.children ?? []).length && cmp(px(style['padding-bottom']), q(String(options.safeArea!.bottom))) < 0 && !layoutWarnings.some(w => w.code === 'W_LAYOUT_SAFE_AREA' && w.path === box.path))
        layoutWarnings.push({ code: 'W_LAYOUT_SAFE_AREA', severity: 'warning', box: box.label, path: box.path, inset: options.safeArea!.bottom,
          message: `${box.label} is fixed to the bottom edge of a viewport-fit=cover page, but its bottom padding (${style['padding-bottom']}) is less than the ${options.safeArea!.bottom}px safe area: its content sits under the home indicator. Use padding-bottom: max(…, env(safe-area-inset-bottom))`, ...ranges(region) });
      // iOS Safari zooms the page in when a field under 16px text takes focus (unless the page forbids zooming, which
      // meta-viewport reports): the layout jumps on every tap into the field.
      if (!box.pseudo && (['select', 'textarea'].includes(box.tag) || (box.tag === 'input' && !['hidden', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'range', 'color', 'file'].includes(box.inputType ?? 'text')))
        && /^\d+(?:\.\d+)?px$/.test(style['font-size']) && Number.parseFloat(style['font-size']) < 16 && !/maximum-scale\s*=\s*1(?:\.0+)?\b|user-scalable\s*=\s*(?:no|0)/i.test(String(root.metaViewport ?? '')) && !layoutWarnings.some(w => w.code === 'W_LAYOUT_INPUT_ZOOM' && w.path === box.path))
        layoutWarnings.push({ code: 'W_LAYOUT_INPUT_ZOOM', severity: 'warning', box: box.label, path: box.path, fontSize: style['font-size'],
          message: `${box.label} has ${style['font-size']} text: iOS Safari zooms the page in when a field under 16px takes focus. Use font-size: 16px (or more) for fields`, ...ranges(region) });
      // A height in vh is the large viewport on mobile browsers (toolbars hidden): while the toolbar shows, the bottom
      // of the box is under it. svh / dvh follow the visible viewport.
      if (!box.pseudo && /(^|[^sld])\bvh\b|\d(?:vh|vmin|vmax)\b/.test(String(style['block-size']).replace(/[sld]v(?:h|min|max)/g, '')) && !layoutWarnings.some(w => w.code === 'W_LAYOUT_VH_TOOLBAR' && w.path === box.path))
        layoutWarnings.push({ code: 'W_LAYOUT_VH_TOOLBAR', severity: 'warning', box: box.label, path: box.path, value: style['block-size'],
          message: `${box.label} is ${style['block-size']} tall: on mobile browsers vh is the viewport with the toolbars hidden, so its bottom is under the toolbar until the page scrolls. Use svh (or dvh) for a box that must fit the visible screen`, ...ranges(region) });
      // Font swap: text in a web font (an @font-face family first in font-family) whose box takes its height from the
      // text is laid out with a fallback font until the file arrives, then again with the web font; unless the font is
      // optional (never swapped in late) the text's lines can change and move what follows (a layout shift).
      // The text changes its box when the box takes its height from it (line-height normal follows the font's metrics;
      // wrapping text can change its line count) or its width (a flex item without a px width).
      const singleLine = ['nowrap', 'pre'].includes(style['white-space']) || ['nowrap', 'one-line'].includes(box.contract?.wrap!);
      const heightFromFont = style['block-size'] === 'auto' && (!/^\d+(?:\.\d+)?px$/.test(style['line-height']) || !singleLine);
      const widthFromFont = parents.at(-1)?.style?.display === 'flex' && !/^\d+(?:\.\d+)?px$/.test(style['inline-size']) && !/^\d+(?:\.\d+)?px$/.test(style['flex-basis']) && style['flex-grow'] === '0';
      if ((box.text || box.inline?.length) && (heightFromFont || widthFromFont) && !layoutWarnings.some(w => w.path === box.path)) {
        const families = String(style['font-family'] ?? '').split(',').map(f => f.trim().replace(/^["']|["']$/g, '').toLowerCase());
        const faces = fontFaces.filter((face: FontFace) => face.family.toLowerCase() === families[0]);
        if (faces.length && faces.some((face: FontFace) => face.display !== 'optional')) {
          const face = faces.find((face: FontFace) => face.display !== 'optional');
          const fallback = fontFaces.find((other: FontFace) => families.slice(1).includes(other.family.toLowerCase()) && other.overrides.length);
          layoutWarnings.push({ code: 'W_LAYOUT_FONT_SWAP', severity: 'warning', box: box.label, path: box.path, family: face.family, display: face.display, ...(fallback ? { fallback: fallback.family } : {}),
            message: `${box.label} is set in the web font ${face.family} (font-display: ${face.display}) and takes its ${heightFromFont ? 'height' : 'width'} from its text: when the font file arrives the text is laid out again${fallback ? `; the fallback ${fallback.family} overrides metrics (${fallback.overrides.join(', ')}), which only reduces the change` : ''}. Use font-display: optional, preload the font, match the fallback metrics (size-adjust, ascent-override, descent-override), or reserve the box's height`, ...ranges(region) });
        }
      }
      // A font-family list that ends without a generic family: when none of the named fonts is there (not installed, the
      // web font file failed or is still loading with font-display: block/swap), the browser falls back to its default
      // font (the initial font-family, Times New Roman in Chromium), not to a font of the same kind. One warning per declaration (the box itself
      // or the ancestor the value is inherited from), on boxes with text only.
      if ((box.text || box.inline?.length) && !box.pseudo) {
        const owner = [...parents, { box, style }].toReversed().find(p => p.style?.$sources?.['font-family']);
        const source = owner?.style.$sources['font-family'], value = String(source?.specified ?? style['font-family'] ?? '').replace(/\s*!important\s*$/i, '');
        const generic = /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|math|emoji|fangsong)$/i;
        const families = value.split(',').map(f => f.trim());
        // Families known to be there: named by the caller (knownFonts, the font files a lint was given), or an @font-face whose sources are all
        // embedded (data: URLs, which cannot fail to load).
        const known = new Set([...(options.knownFonts ?? []), ...fontFaces.filter((face: FontFace) => face.embedded).map((face: FontFace) => face.family)].map(f => f.toLowerCase()));
        if (source && !/var\(|^(?:inherit|initial|unset|revert|revert-layer|ua-default|ua-control)$/i.test(value.trim()) && !families.some(f => generic.test(f) || known.has(f.replace(/^["']|["']$/g, '').toLowerCase()))
          && !layoutWarnings.some(w => w.code === 'W_CSS_FONT_NO_GENERIC' && w.css[0].file === source.file && w.css[0].line === source.line && w.css[0].selector === source.selector))
          layoutWarnings.push({ code: 'W_CSS_FONT_NO_GENERIC', severity: 'warning', box: box.label, path: box.path, value, css: [{ property: 'font-family', file: source.file, line: source.line, selector: source.selector }],
            message: `${source.selector ?? owner.box.label} sets font-family: ${value} with no generic family at the end: where ${families.length > 1 ? 'none of these fonts is' : `${families[0]} is not`} available (not installed, or a web font that failed or has not loaded), ${box.label}'s text falls back to the browser's default font (in Chromium and Firefox usually a serif such as Times New Roman), not to a font of the kind asked for. End the list with a generic family (sans-serif, serif, monospace, system-ui)` });
      }
      // Physical sides in an rtl box: a left/right value written physically (not as an inline-start/end side) that
      // differs from the other side, or text-align: left/right, stays on that side instead of following the reading
      // direction (an ltr style copied into rtl content). A warning: a deliberate physical side is possible.
      if (emit && !box.pseudo && style.direction === 'rtl' && !layoutWarnings.some(w => w.code === 'W_LAYOUT_PHYSICAL_IN_RTL' && w.path === box.path)) {
        const physical = (key: string) => style.$sources?.[key] && !style.$sources[key].logical;
        const found = [];
        for (const kind of ['padding', 'border', 'margin']) for (const side of ['left', 'right']) {
          const key = `${kind}-${side}`, other = `${kind}-${side === 'left' ? 'right' : 'left'}`;
          if (physical(key) && String(style[key]) !== String(style[other])) found.push(key);
        }
        for (const key of ['left', 'right']) if (style.position !== 'static' && physical(key) && style[key] !== 'auto') found.push(key);
        if (physical('text-align') && ['left', 'right'].includes(style['text-align'])) found.push('text-align');
        if (found.length) layoutWarnings.push({ code: 'W_LAYOUT_PHYSICAL_IN_RTL', severity: 'warning', box: box.label, path: box.path, properties: found,
          css: found.map(key => ({ property: key, file: style.$sources[key].file, line: style.$sources[key].line, selector: style.$sources[key].selector })),
          message: `${box.label} is rtl, but ${found.map(key => `${key}: ${style[key]}`).join(', ')} ${found.length > 1 ? 'are' : 'is'} physical: it stays on that side instead of following the reading direction. Use ${found.includes('text-align') ? 'text-align: start/end and ' : ''}the inline-start/inline-end sides`, ...ranges(region) });
      }
      // A form control keeps the UA control font (the default size − 2.67px, and Arial / monospace), not the page font an
      // ancestor sets: its text is smaller than the text around it, in another family, and does not follow the type scale.
      if (emit && !box.pseudo && ['button', 'input', 'select', 'textarea'].includes(box.tag) && (style['font-size'] === 'ua' || style['font-family'] === 'ua-control') && !(box.tag === 'input' && ['checkbox', 'radio', 'range', 'color', 'hidden'].includes(box.inputType!)) && !layoutWarnings.some(w => w.code === 'W_LAYOUT_CONTROL_FONT' && w.path === box.path)) {
        const sizeFrom = style['font-size'] === 'ua' ? [...parents].reverse().find(p => p.style?.$sources?.['font-size'] && p.box) : null;
        const familyFrom = style['font-family'] === 'ua-control' ? [...parents].reverse().find(p => p.style?.$sources?.['font-family'] && p.box) : null;
        const from = sizeFrom ?? familyFrom;
        const kept = [sizeFrom ? `font-size: ${sizeFrom.box.label} sets ${sizeFrom.style['font-size']}, but the control keeps the UA size (13.33px at a 16px default)` : null, familyFrom ? `font-family: ${familyFrom.box.label} sets ${familyFrom.style['font-family']}, but the control keeps the UA ${box.tag === 'textarea' ? 'monospace' : 'Arial'}` : null].filter(Boolean);
        if (from) layoutWarnings.push({ code: 'W_LAYOUT_CONTROL_FONT', severity: 'warning', box: box.label, path: box.path, inheritedFrom: from.box.label,
          message: `${box.label} is a <${box.tag}>, which does not inherit ${kept.join('; nor ')}. Add button, input, select, textarea { font: inherit }`, ...ranges(region) });
      }
      // Declarations a display makes inert (the layout ignores them; the author meant something): grid placement on a
      // flex item, flex factors on a grid item, and container properties of the other layout model on the box itself.
      // The facts it is judged on: a block container is laid out as a one-column grid ($blockFlow), so its children's
      // parent is display: block.
      // The paint behind a component's root and the root's own (ADR 0031, accessibility): the layers that lie behind the
      // body's children (the body and the html), behind the boxes that stand for a child's root or for children (their
      // ancestors), and each child of the body's own layer. {varied} where they differ between the pieces laid out.
      if (options.accessibility && emit && !box.pseudo && !box.anonymous && (box.tag === 'body' || placeholderTags.has(box.tag) || parents.at(-1)?.box?.tag === 'body')) {
        const chain = [...ancestorPaint, ...parents.map((parent: Ancestor, i: number) => captionBackdrop(parent, parents[i + 1]?.box ?? box, paintFacts(parent.style)))];
        const entry = { path: box.path, tag: box.tag, behind: (box.tag === 'body' ? [...chain, paintFacts(style)] : chain).map(paintLayer), own: paintLayer(paintFacts(style)) };
        const seen = paintContext.get(box.path), key = JSON.stringify([entry.behind, entry.own]);
        paintContext.set(box.path, seen && (seen.varied || JSON.stringify([seen.behind, seen.own]) !== key) ? { path: box.path, tag: box.tag, varied: true } : entry);
      }
      if (emit) {
        const parentDisplay = parents.at(-1)?.style.$blockFlow ? 'block' : parents.at(-1)?.style.display;
        inertDeclarations(box, style, { parents, parentDisplay, inFlow: style.position !== 'absolute' }, region);
      }
      geometry.push({ box, path: box.path, region, origin: underClip ? null : ownOrigin, ...(style.$contentLead ? { contentLead: style.$contentLead } : {}), ...(style.$contentLeadUnknown ? { contentLeadUnknown: true } : {}), ...(fixedFrom ? { fixedFrom } : {}), ...(style.$listItem && style['list-style-type'] !== 'none' && style['list-style-position'] !== 'inside' && style.direction !== 'rtl' ? { outsideMarker: style['list-style-type'] } : {}), ...(style.display === 'grid' && /^(?:\s*(?:repeat\(\s*\d+\s*,\s*\d+(?:\.\d+)?px\s*\)|\d+(?:\.\d+)?px))+\s*$/.test(String(style['grid-template-columns'])) ? { fixedTracks: style['grid-template-columns'] } : {}), ...((box.text || box.inline?.length) && !box.pseudo && ['normal', 'pre-wrap', 'pre-line'].includes(style['white-space']) && style['overflow-wrap'] === 'normal' ? { wrapsByWords: true } : {}), ...(style.$widthFromAttribute ? { widthFromAttribute: style.$widthFromAttribute } : {}), ...(/\dvw\b|\bvw\)/.test(String(style.$sources?.['inline-size']?.specified ?? '')) ? { vwInline: style.$sources['inline-size'].specified } : {}), ...(/^100%$/.test(String(style.$sources?.['inline-size']?.specified ?? '').trim()) && ['left', 'right'].some(side => /^\d+(?:\.\d+)?px$/.test(String(style[`margin-${side}`])) && cmp(px(style[`margin-${side}`]), zero) > 0) ? { fullWidthMargins: ['left', 'right'].map(side => `margin-${side}`).filter(key => /^\d+(?:\.\d+)?px$/.test(String(style[key])) && cmp(px(style[key]), zero) > 0).map(key => `${key}: ${style[key]}`) } : {}), ...(style['box-sizing'] === 'content-box' && /^100%$/.test(String(style.$sources?.['inline-size']?.specified ?? '').trim()) && ['left', 'right'].some(side => cmp(px(style[`padding-${side}`] === 'ua' ? '0' : style[`padding-${side}`]), zero) > 0 || cmp(px(style[`border-${side}`] === 'ua' ? '0' : style[`border-${side}`]), zero) > 0) ? { contentBoxFull: ['left', 'right'].flatMap(side => [`padding-${side}`, `border-${side}`]).filter(key => style[key] && !['0', '0px', 'ua'].includes(String(style[key]))) } : {}), ...(style.$imageRatio ? { imageRatio: style.$imageRatio } : {}), clipOrigin: ownOrigin, ...(style.position === 'absolute' ? { containingPath: available.containingBlock?.path } : {}), ...(style.$fixed ? { fixed: true } : {}), ...(paintsInline(style, parents) ? { paintsInline: true } : {}), ...(style.$uaControl ? { uaControl: true } : {}), ...(style.$sticky ? { sticky: { parent: parents.at(-1)?.box.path ?? null } } : {}), inline: painted.inline, block: painted.block, position: style.position,
        borders: Object.fromEntries(['left','right','top','bottom'].map(side => [side, px(style[`border-${side}`])])) as unknown as Sides,
        // html or body: content past its block end is the page scroll (pageFlow), not a child sticking out.
        ...(pageFlow(box, style, available, parents) ? { pageFlow: true } : {}),
        // Content aligned towards the end (center, end): overflowing content may lie before the start edge.
        ...(['justify-content', 'align-content', 'align-items'].some(key => /^(?:center|end|flex-end|unsafe\b)/.test(String(style[key] ?? ''))) ? { alignsContent: true } : {}),
        ...(isSpacing(style['padding-bottom']) ? { paddingBlockEnd: spacing(style['padding-bottom']) } : {}),
        ...(isSpacing(style['padding-right']) ? { paddingInlineEnd: spacing(style['padding-right']) } : {}),
        // overflow: clip clips without scrolling (hidden still scrolls a focused descendant into view).
        clipAxes: { inline: style['overflow-x'] === 'clip', block: style['overflow-y'] === 'clip' },
        // The axes on which its overflow clips its content (a visible axis beside a hidden/auto/scroll one computes to
        // auto), and whether it scrolls it (positions inside then follow a scroll offset). The root's overflow applies
        // to the viewport, not to its box.
        ...(box.documentRoot && available.root ? {} : (() => {
          const x = String(style['overflow-x']), y = String(style['overflow-y']), scrolls = (v: string) => !['visible', 'clip'].includes(v);
          const clips = { inline: x !== 'visible' || scrolls(y), block: y !== 'visible' || scrolls(x) };
          return clips.inline || clips.block ? { overflowClips: clips, scroller: scrolls(x) || scrolls(y) } : {};
        })()),
        overflow: ['hidden','clip'].includes(overflowValue) ? 'clip' : ['auto','scroll'].includes(overflowValue) ? 'scroll' : 'visible', overflowValue,
        // Where a single line of text starts inside the box (font-derived text extents).
        content: { left: sum(scalar(px(style['border-left'])), spacing(style['padding-left'])), top: sum(scalar(px(style['border-top'])), spacing(style['padding-top'])), inline: contentInline },
        textAlign: style['text-align'], lineHeight: style['line-height'], whiteSpace: style['white-space'], direction: style.direction, overflowX: style['overflow-x'], overflowY: style['overflow-y'], painted: paints(style),
        // z-index applies to positioned boxes and to grid/flex items.
        zIndex: style['z-index'] !== 'auto' && (style.position !== 'static' || ['grid', 'flex'].includes(parents.at(-1)?.style.display!)) ? Number(style['z-index']) : null,
        paint: paintFacts(style), chain: [...ancestorPaint, ...parents.map((parent: Ancestor, i: number) => captionBackdrop(parent, parents[i + 1]?.box ?? box, paintFacts(parent.style))), paintFacts(style)],
        contentBlockSize: contentBlock ?? null, fontSize: style['font-size'],
        // The focused paint (paint-only :focus/:focus-visible/:focus-within rules) of focusable boxes.
        ...(focusableBox(box) || box.tag === 'a' ? { hoverStates: styles(box, region, parents.map((p: any) => ({ ...p, names: p.names ?? [] })), parents.at(-1)?.style, false, false, hoverState).map(s => ({ region: s.region, paint: paintFacts(s.style) })) } : {}),
        // (a transition too, checklist E4: whether reduce shortens it)
        ...(style['animation-name'] !== 'none' || /[1-9]/.test(String(style['transition-duration'] ?? '')) ? { reducedMotion: styles(box, region, parents.map((p: any) => ({ ...p, names: p.names ?? [] })), parents.at(-1)?.style, false, false, new Set(['prefers-reduced-motion:reduce'])).map(s => ({ region: s.region, paint: paintFacts(s.style) })) } : {}),
        // Both checked states of a checkbox/radio (paint-only :checked rules), for the checked-indicator rule.
        // A ::before/::after generated in a state is described by its content and paint (`marks`); one that is not
        // absolutely positioned would move the layout (`markUnknown`).
        ...(box.tag === 'input' && ['checkbox', 'radio'].includes(box.inputType!) ? { checkedStates: ['checked', 'unchecked'].map(name => styles(box, region, parents.map((p: any) => ({ ...p, names: p.names ?? [] })), parents.at(-1)?.style, false, false, new Set([name])).flatMap(s => {
          const owner = [...parents.map((p: any) => ({ ...p, names: p.names ?? [] })), { box, style: s.style, names: [] }];
          let pieces = [{ region: s.region, marks: [], markUnknown: false }];
          for (const kind of ['before', 'after']) pieces = pieces.flatMap((piece: any) => styles({ ...box, pseudo: kind, origin: box }, piece.region, owner, s.style, false, false, new Set([name])).map(m => {
            const generated = !['none', 'normal'].includes(String(m.style.content ?? 'none')) && m.style.display !== 'none';
            return { region: m.region, marks: generated ? [...piece.marks, JSON.stringify([kind, m.style.content, m.style['background-color'], m.style.color, m.style.visibility, m.style.opacity])] : piece.marks, markUnknown: piece.markUnknown || (generated && m.style.position !== 'absolute') };
          }));
          return pieces.map((piece) => ({ region: piece.region, paint: paintFacts(s.style), marks: piece.marks.join('|'), markUnknown: piece.markUnknown }));
        })) } : {}),
        // The placeholder text's paint (::placeholder rules; Chromium's UA color is rgb(117, 117, 117), measured).
        ...(box.placeholder && ['input', 'textarea'].includes(box.tag) ? { placeholderPaint: styles({ ...box, pseudo: 'placeholder', origin: box }, region, [...parents, { box, style, names: [] }], style, false, false, new Set(['::placeholder'])).map(s => ({ region: s.region, color: s.style.$sources.color ? s.style.color : '#757575', opacity: s.style.opacity })) } : {}),
        ...(focusableBox(box) ? { focusStates: styles(box, region, parents.map((p: Ancestor) => ({ ...p, names: p.names ?? [] })), parents.at(-1)?.style, false, false, focusState).map(s => ({ region: s.region, paint: paintFacts(s.style), authorOutline: Boolean(s.style.$sources['outline-style']), ...focusMove(box, style, s.style, available, inline, blockSize, parents), ...(s.style['z-index'] !== style['z-index'] ? { zIndex: s.style['z-index'] !== 'auto' && (style.position !== 'static' || ['grid', 'flex'].includes(parents.at(-1)?.style.display!)) ? Number(s.style['z-index']) : null } : {}) })) } : {}) } as any);
      if (box.inline?.length) inlineContent(box, style, region, [...parents, { box, style, inline: contentInline, block: contentBlock }], geometry.at(-1)!.chain, geometry.at(-1));
      else if (box.contract?.textMetrics?.inlineAtomicPositions) checkInlineAtomicPositions(box, []);
      const shown = scaled(style, underClip ? null : origin, inline, blockSize);
      const rect=shown.origin && shown.block ? {inlineStart:affine(shown.origin.inline),blockStart:affine(shown.origin.block),inlineSize:affine(shown.inline),blockSize:affine(shown.block)} : null;
      const display = style.$blockFlow ? 'block' : String(style.$inlineDisplay ?? style.display), itemDiffers = box.pseudo ? [] : gridItemDiffers(style, String(style.$inlineDisplay ?? display));
      const sizeRow = { box: box.label, path: box.path, position:style.position, display, float: style.float, ...(itemDiffers.length ? { gridItemDiffers: itemDiffers } : {}), alignContent: style.$buttonCentre ? 'safe center' : String(style['align-content'] ?? 'normal'), ...positioned,...(rect ? {rect} : {}), boxSizing: style['box-sizing'], boxSizingSource: style.$sources['box-sizing'],
        ...(available.collapsedTop || available.collapsedBottom ? {childMarginCollapsedThrough: true} : {}),
        paddingInlineSize:affine(diff(inline,scalar(add(px(style['border-left']),px(style['border-right']))))),
        ...(blockSize ? {paddingBlockSize:affine(diff(blockSize,scalar(add(px(style['border-top']),px(style['border-bottom'])))))} : {}),
        // Explicit absolute sizing determines its public allocation independently
        // from child requirements. The enclosing padding box stays separate.
        allocatedInlineSize:affine(style.position==='absolute' ? inline : available.inline),
        ...(available.block ? {allocatedBlockSize:affine((style.position==='absolute' ? blockSize : available.block)!)} : {}),
        inlineSize:affine(inline),contentInlineSize:affine(contentInline),
        ...(blockSize ? {blockSize:affine(blockSize)} : {}),...(contentBlock ? {contentBlockSize:affine(contentBlock)} : {}),...ranges(region) };
      Object.defineProperty(sizeRow, '$shown', { value: { region, ...shown }, writable: true, enumerable: false });
      sizes.push(sizeRow);
      // rtl: the container places its children mirrored in its content box (each child's subtree moves; its own
      // interior follows its own direction). Absolute descendants use physical insets, so they are not modeled here.
      if (style.direction === 'rtl' && box.children.length && origin && box.$starts) {
        const L = sum(origin.inline, scalar(add(px(style['border-left']), px(style['padding-left'])))), R = diff(sum(origin.inline, inline), scalar(add(px(style['border-right']), px(style['padding-right']))));
        const childOf = (path: string) => path.slice(0, path.lastIndexOf('/')) === box.path;
        const rows = geometry.slice(box.$starts.geometry), sizeRows = sizes.slice(box.$starts.sizes);
        // An absolute child is placed by physical insets: the container does not mirror it.
        for (const child of rows.filter(row => childOf(row.path) && row.position !== 'absolute' && intersectRegions(row.region, region) && (row.origin || row.clipOrigin))) {
          const at = child.origin ?? child.clipOrigin, dx = diff(diff(sum(L, R), times(at!.inline, q(2))), child.inline!);
          // An absolute box keeps its physical place unless its containing block moves with this child.
          const within = (path: string) => path === child.path || isDescendant(child.path, path);
          const stays = rows.filter(row => row.position === 'absolute' && row !== child && isDescendant(child.path, row.path) && !(row.containingPath && within(row.containingPath))).map(row => row.path);
          const moved = (row: Row) => (row === child || (isDescendant(child.path, row.path) && intersectRegions(row.region, child.region))) && !stays.some(path => row.path === path || isDescendant(path, row.path));
          const shift = (o: any) => o ? { inline: sum(o.inline, dx), block: o.block } : o;
          for (const row of rows.filter(row => moved(row) && !row.$mirrored?.has(box.path))) {
            row.origin = shift(row.origin); row.clipOrigin = shift(row.clipOrigin);
            // A focused position (a :focus rule moving the box by its insets) was laid out with the box: it moves with it.
            if (row.focusStates) row.focusStates = row.focusStates.map((state: FocusState) => state.origin ? { ...state, origin: shift(state.origin) } : state);
            if (row.bounds) row.bounds = row.bounds.map((piece: BoundsPiece) => ({ ...piece, outer: piece.outer && { ...piece.outer, origin: shift(piece.outer.origin) }, inner: piece.inner && { ...piece.inner, origin: shift(piece.inner.origin) } }));
            (row.$mirrored ??= new Set()).add(box.path);
          }
          for (const row of sizeRows.filter(row => row.$shown && (row.path === child.path || isDescendant(child.path, row.path)) && !stays.some(path => row.path === path || isDescendant(path, row.path)) && intersectRegions(row.$shown.region, child.region))) {
            row.$shown = { ...row.$shown, origin: shift(row.$shown.origin) };
            if (row.rect && row.$shown.origin) row.rect = { ...row.rect, inlineStart: affine(row.$shown.origin.inline) };
          }
        }
      }
      // An arbitrary rotation: the box's circumscribed rectangle (an upper bound: |cos|·w/2 + |sin|·h/2 per half
      // extent, rounded up) is what it may cover; its descendants have no position either.
      // Composed with translations and scales (linear-any, checklist B2): |L11|·w/2 + |L12|·h/2 and |L21|·w/2 + |L22|·h/2
      // per half extent, about the centre moved by the translation t + W·u + H·w (each rounded outward by 1e-5 px).
      const turn = /^rotate-any\((-?[\d.]+)\)$/.exec(String(style.transform)), general = /^linear-any\((.+)\)$/.exec(String(style.transform));
      if ((turn || general) && origin && blockSize) {
        const radians = turn ? Number(turn[1]) * Math.PI / 180 : 0, up = (v: number) => q(String(Math.ceil(Math.abs(v) * 1e6 + 1) / 1e6));
        const L = general ? general[1].split(' ').map(Number) : [Math.cos(radians), -Math.sin(radians), Math.sin(radians), Math.cos(radians), 0, 0, 0, 0, 0, 0];
        const half = div(one, q(2)), slack = q('0.00001');
        const extentInline = sum(sum(times(inline, mul(up(L[0]), half)), times(blockSize, mul(up(L[1]), half))), scalar(slack)), extentBlock = sum(sum(times(inline, mul(up(L[2]), half)), times(blockSize, mul(up(L[3]), half))), scalar(slack));
        const exactly = (v: number) => q((Math.round(v * 1e6) / 1e6).toFixed(6));
        const move = (k: number) => sum(sum(scalar(exactly(L[4 + k])), times(inline, exactly(L[6 + k]))), times(blockSize, exactly(L[8 + k])));
        const centre = { inline: sum(sum(origin.inline, times(inline, half)), move(0)), block: sum(sum(origin.block, times(blockSize, half)), move(1)) };
        const own = geometry.findLast(row => row.path === box.path && intersectRegions(row.region, region));
        if (own) own.rotatedBounds = { origin: { inline: diff(centre.inline, extentInline), block: diff(centre.block, extentBlock) }, inline: times(extentInline, q(2)), block: times(extentBlock, q(2)) };
        // (A focused position goes with them: unknown, as the descendant's own.)
        if (box.$starts) for (const row of geometry.slice(box.$starts.geometry).filter(row => isDescendant(box.path, row.path) && intersectRegions(row.region, region))) {
          row.origin = null; row.clipOrigin = null; row.rotatedBy = box.path;
          if (row.focusStates) row.focusStates = row.focusStates.map((state: FocusState) => state.origin ? (({ origin, inline, block, ...rest }) => ({ ...rest, originUnknown: true }))(state) : state);
        }
      }
      // A scale maps the painted descendants too: r ↦ C + s·(r − C) about the box's centre C (affine, s constant).
      const matrix = linearOf(style);
      if (matrix && (box.children.length || box.inline?.length) && origin && blockSize && box.$starts) {
        const half = div(one, q(2));
        const map = mapper(matrix, { inline: sum(origin.inline, times(inline, half)), block: sum(origin.block, times(blockSize, half)) });
        const inside = (row: Row) => isDescendant(box.path, row.path) && intersectRegions(row.region, region);
        for (const row of geometry.slice(box.$starts.geometry).filter(inside)) {
          // A focused position (a :focus rule moving the box by its insets) is painted through the same transform.
          if (row.focusStates) row.focusStates = row.focusStates.map((state: FocusState) => {
            if (!state.origin) return state;
            const focused = map({ origin: state.origin, inline: state.inline ?? row.inline, block: state.block ?? row.block });
            return focused?.origin ? { ...state, origin: focused.origin, inline: focused.inline, block: focused.block } : (({ origin, inline, block, ...rest }) => ({ ...rest, originUnknown: true }))(state);
          });
          Object.assign(row, map(row));
          if (row.bounds) row.bounds = row.bounds.map((piece: any) => ({ ...piece, outer: piece.outer && map(piece.outer), inner: piece.inner && map(piece.inner) }));
        }
        for (const row of sizes.slice(box.$starts.sizes).filter(row => row.$shown && isDescendant(box.path, row.path) && intersectRegions(row.$shown.region, region))) {
          const moved = map(row.$shown);
          row.$shown = { ...row.$shown, ...moved };
          if (row.rect && moved.origin && moved.block) row.rect = { inlineStart: affine(moved.origin.inline), blockStart: affine(moved.origin.block), inlineSize: affine(moved.inline), blockSize: affine(moved.block) };
        }
      }
    }
    if (!box.children.length) {
      if (box.text && contract.minInlineSize === undefined && (contract.overflow ?? 'fit') === 'fit') unknown('U_LAYOUT_INTRINSIC', 'Text needs a minInlineSize bound or an explicit overflow policy', undefined, box);
      // (A height left unknown, as lines: N without a min-height, was reported where it was left so: contentBlock is null.)
      if (block && contentBlock && box.text && (contract.overflowBlock ?? 'fit') === 'fit' && !style.$lineClamp) {
        if (contract.intrinsicBlockSize !== undefined) for (const required of intrinsic(box, contentInline, region)) {
          // Wrapped text reports the lines it needs at this width and how many the box holds.
          const needed = contract.textMetrics?.kind === 'lines' ? Math.round(number(evaluate(required.value, { x: zero, y: zero })) / contract.font!.lineHeight!) : 0;
          const annotate = needed ? (offered: Rational) => ({ text: { lines: needed, fitsLines: fittingLines(contract.font!.lineHeight!, offered, needed) } }) : undefined;
          if (contract.intrinsicBlockUpperBound) { if (clip(required.region, diff(required.value, contentBlock), true)) unknown('U_LAYOUT_TEXT_LINES', `${box.label}'s text may take up to ${contract.textMetrics?.linesBound?.lines} lines, which its height does not hold everywhere; whether the shown text does is not decided (give it the height of those lines)`, undefined, box); continue; }
          if (emit && !visuallyHiddenStyle(style)) (box.tableCell ? cellGrows : obligation)(contentBlock, required.value, box, required.region, 'E_LAYOUT_CONTENT', 'block', true, undefined, annotate);
        }
        else if (contract.minBlockSize === undefined) unknown('U_LAYOUT_INTRINSIC', 'Text needs a block-height contract or an explicit overflowBlock policy', undefined, box);
      }
    }
    return { region, inline, block: blockSize };
  }

  // Root-relative border coordinates. Scroll offsets/gutter placement and shared
  // subgrid line offsets are deliberately outside the first transition profile.
  // A px translate moves the box (and, through its origin, its descendants) after layout.
  const isDescendant = (a: string, b: string) => b.startsWith(a + '/');
  const intersectRegions = (a: Region, b: Region) => Boolean(intersect(a, b));
  // A linear transform with one nonzero entry per row (scale, quarter-turn rotation) about the box's centre keeps
  // rectangles axis-aligned: each new axis interval is a scaled (and possibly flipped) old one, so it stays affine.
  const rational = (v: string) => { const [n, d = '1'] = v.split('/'); return div(q(n), q(d)); };
  const affineOf = (style: Styles) => { const m = /^affine\((.+)\)$/.exec(style.transform ?? 'none'); return m ? m[1].split(' ').map(rational) : null; };
  function linearOf(style: Styles) {
    const m = affineOf(style);
    return m && !(cmp(m[0], one) === 0 && cmp(m[1], zero) === 0 && cmp(m[2], zero) === 0 && cmp(m[3], one) === 0) ? m.slice(0, 4) : null;
  }
  function mapper(matrix: Rational[], centre: { inline: Expression; block: Expression; }) {
    const [a, b, c, d] = matrix;
    const axis = (p: Rational, r: Rational) => cmp(p, zero) !== 0 ? { coef: p, from: 'inline' } : { coef: r, from: 'block' };
    const rows = [axis(a, b), axis(c, d)];
    return (rect: any) => {
      if (!rect?.origin || !rect.block) return rect;
      const rel: Record<string, any> = { inline: [diff(rect.origin.inline, centre.inline), diff(sum(rect.origin.inline, rect.inline), centre.inline)], block: [diff(rect.origin.block, centre.block), diff(sum(rect.origin.block, rect.block), centre.block)] };
      const size: Record<string, any> = { inline: rect.inline, block: rect.block };
      const out = rows.map(({ coef, from }) => cmp(coef, zero) > 0 ? { lo: times(rel[from][0], coef), size: times(size[from], coef) } : { lo: times(rel[from][1], coef), size: times(size[from], mul(coef, minusOne)) });
      return { origin: { inline: sum(centre.inline, out[0].lo), block: sum(centre.block, out[1].lo) }, inline: out[0].size, block: out[1].size };
    };
  }
  function scaled(style: Styles, origin: Axes | null, inline: Expression, blockSize: Expression | null) {
    // An arbitrary rotation leaves no axis-aligned painted box: no position (its circumscribed rectangle is recorded).
    if (/^(?:rotate|linear)-any\(/.test(String(style.transform))) return { origin: null, inline, block: blockSize };
    const matrix = linearOf(style);
    if (!matrix || !origin || !blockSize) return { origin: matrix ? null : origin, inline, block: blockSize };
    const half = div(one, q(2)), centre = { inline: sum(origin.inline, times(inline, half)), block: sum(origin.block, times(blockSize, half)) };
    return mapper(matrix, centre)({ origin, inline, block: blockSize });
  }
  function translated(style: Styles, origin: Axes | null, size: { inline: Expression; block: Expression; } | { inline: Expression; block: Expression | null; }) {
    const m = affineOf(style);
    if (!origin || !m) return origin;
    // Percentages scale with the box's own size: t0 + W·u + H·v.
    const needsH = cmp(m[8], zero) !== 0 || cmp(m[9], zero) !== 0;
    if (needsH && !size?.block) return null;
    // em: the element's font-size, which must be a px value.
    const needsEm = cmp(m[10], zero) !== 0 || cmp(m[11], zero) !== 0;
    if (needsEm && !/^\d+(?:\.\d{1,20})?px$/.test(style['font-size'])) throw Object.assign(new Error(`An em translation needs a px font-size (got ${style['font-size']})`), { code: 'U_LAYOUT_CSS' });
    const em = needsEm ? px(style['font-size']) : zero;
    // rem: the root element's font-size, known only when the analysed root is html with a px font-size.
    const needsRem = cmp(m[12], zero) !== 0 || cmp(m[13], zero) !== 0;
    if (needsRem && !rootFontSize) throw Object.assign(new Error('A rem translation needs the html root with a px font-size in the analysed tree'), { code: 'U_LAYOUT_CSS' });
    const rem = needsRem ? rootFontSize : zero;
    const along = (k: number) => sum(sum(sum(scalar(m[4 + k]), times(size.inline, m[6 + k])), needsH ? times(size.block!, m[8 + k]) : scalar(zero)), scalar(add(mul(em, m[10 + k]), mul(rem!, m[12 + k]))));
    return offset(origin, along(0), along(1));
  }
  function resolvedOrigin(style: Styles,available: Available,inline: Expression,blockSize: Expression | null,parents: Ancestor[]) {
    return relativelyOffset(style, translated(style, untranslatedOrigin(style,available,inline,blockSize,parents), { inline, block: blockSize }));
  }
  // position: relative (checklist D1): the box and its contents move by its offsets, nothing else is laid out again
  // (CSS 2 §9.4.3: top over bottom; left over right in ltr). The offsets are px here; an inline offset in an rtl box is
  // refused before (its children are placed mirrored).
  function relativelyOffset(style: Styles, origin: Axes | null) {
    if (!origin || style.position !== 'relative') return origin;
    const v = (key: string) => { const m = /^(-?(?:\d+(?:\.\d+)?|\.\d+))px$|^(0)$/.exec(String(style[key] ?? 'auto')); return m ? q(m[1] ?? '0') : null; };
    const [top, bottom, left, right] = ['top', 'bottom', 'left', 'right'].map(v);
    const dy = top ?? (bottom === null ? zero : mul(bottom, minusOne));
    const dx = left ?? (right === null ? zero : mul(right, minusOne));
    if (cmp(dx, zero) === 0 && cmp(dy, zero) === 0) return origin;
    return offset(origin, scalar(dx), scalar(dy));
  }
  function untranslatedOrigin(style: Styles,available: Available,inline: Expression,blockSize: Expression | null,parents: Ancestor[]) {
    // overflow: clip never scrolls, so positions inside it stay exact; hidden/auto/scroll may be scrolled.
    // (The document root's overflow is the viewport's: its scrolling is the page scroll, already modeled; at scroll 0
    // positions inside it are exact.)
    // scroll-zero (an internal re-analysis): positions inside scroll containers at their initial scroll offset 0, exact
    // there; only the cover findings at that offset are taken from it.
    const scrollZero = preferences.includes('scroll-zero');
    if(!block || clipChain(parents, style).some((p: any)=>p.clipped && !scrollZero) || parents.some((p: any)=>p.subgrid) || (!scrollZero && !available.root && ['overflow-x','overflow-y'].some(key=>!['visible','clip'].includes(style[key]))) ||
      ['grid-template-columns','grid-template-rows'].some(key=>style[key]==='subgrid')) return null;
    if(style.position!=='absolute') {
      // Cross-axis alignment of a flex item that is not stretched.
      let origin = available.origin ?? null;
      if (origin && available.alignBlock !== undefined) origin = blockSize ? { inline: origin.inline, block: sum(origin.block, times(diff(available.block!, blockSize), available.alignBlock)) } : available.$startForNow ? origin : null;
      if (origin && available.alignInline !== undefined) origin = { inline: sum(origin.inline, times(diff(available.inline, inline), available.alignInline)), block: origin.block };
      return origin;
    }
    const containing=available.containingBlock;
    // A content-sized height is not known while the children are laid out: a box placed by its top does not need it.
    const startPlaced = style.top !== undefined && style.top !== 'auto';
    if(!containing?.origin || (!blockSize && !startPlaced)) return null;
    // (The static position on an axis whose insets are both auto, as in finish; not known yet in this pass: no position.)
    if (available.staticOrigin === null && staticAxis(style)) return null;
    const staticRelative = available.staticOrigin ? { inline: diff(available.staticOrigin.inline, containing.origin.inline), block: diff(available.staticOrigin.block, containing.origin.block) } : undefined;
    const local=absoluteOrigin(style,containing,{inline,block:blockSize ?? scalar(0)},staticRelative);
    return offset(containing.origin,local.inline,local.block);
  }

  function subgridGeometry(style: Styles, box: Box, available: Available, region: Region, emit: boolean) {
    const axes: Record<string, any> = {};
    let geometryRegions = [region];
    for (const [axis, property, sides, gapProperty] of [
      ['inline', 'grid-template-columns', ['left', 'right'], 'column-gap'],
      ['block', 'grid-template-rows', ['top', 'bottom'], 'row-gap'],
    ]) {
      if (style.display !== 'grid' || !/^subgrid\b/.test(style[property as any])) continue;
      if (style[property as any] !== 'subgrid') throw subgridError('Subgrid line names and repeat syntax are not modeled', box, region, axis);
      if (style['container-type'] !== 'normal') throw subgridError('Subgrid size-query containment differs across target browsers; put the size query container on a parent', box, region, axis);
      const parent = available.tracks?.[axis as any];
      if (!parent) throw subgridError('Subgrid requires resolved parent tracks; external parents and intrinsic row contributions are not modeled', box, region, axis);
      if (style[`${axis}-size`] !== 'auto') throw subgridError('Checked subgrids require auto size in their shared axis', box, region, axis);
      if (style[`min-${axis}-size`] !== 'auto' && cmp(px(style[`min-${axis}-size`]), zero) !== 0) throw subgridError('Minimum size on a shared subgrid axis is outside the checked subset', box, region, axis);
      const insets = (sides as string[]).map((side: string) => add(px(style[`padding-${side}`]), px(style[`border-${side}`])));
      const gap = gapSize(style[gapProperty as any], parent), values = inheritTracks(parent, gap, ...(insets as [any, any]));
      axes[axis as any] = { ...parent, gap, values, insets };
      for (const value of values) geometryRegions = bounded(geometryRegions.flatMap(region => {
        const parts = partition(region, value, '>=');
        for (const failed of parts.no) diagnostics.push({ code: 'U_LAYOUT_SUBGRID', severity: 'unknown', message: 'Subgrid gap/insets produce a negative effective track; CSS collapse is not modeled', box: box.label, path: box.path, source: box.source, axis, ...ranges(failed) });
        return parts.yes;
      }));
    }
    if (emit) for (const geometryRegion of geometryRegions) for (const [axis, inheritedAxis] of Object.entries(axes)) subgrids.push({ box: box.label, path: box.path, axis,
      parent: inheritedAxis.box.label, parentPath: inheritedAxis.box.path, startLine: inheritedAxis.startLine, span: inheritedAxis.values.length,
      gap: constantOf(inheritedAxis.gap) ? exact(inheritedAxis.gap.b) : affine(inheritedAxis.gap), insets: inheritedAxis.insets.map(exact), tracks: inheritedAxis.values.map(affine), ...ranges(geometryRegion) });
    return { axes, regions: geometryRegions };
  }

  // What tableAsGrid writes on a table's sections, rows and cells.
  const tableMarks = ['tableArea', 'tableAt', 'tableBaselineGroup', 'tableBaselineShift', 'tableBaselineTop', 'tableCaption', 'tableCell', 'tableFlow', 'tableMeasuredSpan', 'tablePart', 'tableRowSpan', 'tableStackedSpan', 'tableStretch', 'stackedProfiles', '$collapsed'];
  // The parts of a table's region in each of which every section, row and cell is either shown or not.
  function tableVisibility(table: Box, state: StyleState, parents: Ancestor[]): Region[] {
    let pieces = [state.region];
    const visit = (box: Box, from: Styles, at: Ancestor[], depth: number) => { for (const child of box.children ?? []) {
      const inner = [...at, { box, style: from }];
      let first: Styles | undefined;
      pieces = pieces.flatMap(piece => { const list = styles(child, piece, inner, from, false, false); first ??= list[0]?.style;
        return new Set(list.map(st => st.style.display === 'none')).size > 1 ? list.map(st => st.region) : [piece]; });
      if (pieces.length > 64) throw new Error('Table region limit exceeded');
      if (depth && first && child.tag !== 'caption') visit(child, first, inner, depth - 1);
    } };
    visit(table, state.style, parents, 2);
    return pieces;
  }

  // Fixed table layout (CSS 2.2 §17.5.2.1) as a grid, measured equal in Chromium: column widths
  // from the first row (px widths share the width in proportion, auto columns take the rest),
  // border-spacing as gaps and as an inset inside the padding, rows as tall as their tallest cell.
  function tableAsGrid(table: Box, style: Styles, region: Region, parents: Ancestor[], emit: boolean, available: Available, probe?: any[]): any {
    const fail = (message: string) => { throw Object.assign(new Error(message), { code: 'U_LAYOUT_TABLE' }); };
    // The table's sections, rows and cells that are rendered: a display: none one is not there (its column's place is
    // taken by the next cell, and a hidden first row does not size the columns; measured in Chromium, Firefox and
    // WebKit, checklist I69). One hidden in a part of this region only: the caller splits the region (tableStates).
    // tableAsGrid runs more than once (a probe pass, then the layout, for each part of the range): each pass reads the
    // cascade's own borders, and leaves nothing of the pass before.
    const rendered = new Map<Box, Box[]>(), shown = (box: Box) => rendered.get(box) ?? [];
    const keepRendered = (box: Box, states: Styles[], at: Ancestor[], depth: number) => rendered.set(box, (box.children ?? []).filter(child => {
      for (const key of tableMarks) delete (child as any)[key];
      const own = states.flatMap(from => styles(child, region, [...at, { box, style: from }], from, false, false).map(st => st.style)), visible = own.filter(st => st.display !== 'none');
      if (visible.length && visible.length < own.length) fail(`${child.label} is hidden in some states only, so the table's cells are not known`);
      if (depth && visible.length && child.tag !== 'caption') keepRendered(child, visible, [...at, { box, style: states[0] }], depth - 1);
      return visible.length > 0;
    }));
    keepRendered(table, [style], parents, 2);
    // The styles of a section, row or cell, each inheriting from the one it is in: a custom property set on a row group
    // or a row may decide any of them.
    const inside = new Map([...rendered].flatMap(([box, children]) => children.map(child => [child, box] as const)));
    const stylesOf = (part: Box): StyleState[] => { const parent = inside.get(part)!;
      return (parent === table ? [{ region, style }] : stylesOf(parent)).flatMap(from => styles(part, from.region, parents, from.style, false, false)); };
    // Table layout is modeled as Chromium lays tables out (measured); Firefox and WebKit share rowspan heights and
    // automatic column widths differently, and WebKit sizes fixed tables differently (docs/css-baseline.md).
    if (uaEngine && uaEngine !== 'chromium') {
      // WebKit (Playwright 27.2, measured): a table that is an item of a row flex container comes out wider than its
      // flex size by its own horizontal border on its first layout (a fresh load), and at the flex size after any
      // later relayout (a resize): which one a page shows depends on its history, so it is not modeled.
      const parent = parents.at(-1)?.style, bordered = ['left', 'right'].some(side => cmp(px(style[`border-${side}`] ?? '0'), zero) > 0);
      if (uaEngine === 'webkit' && bordered && ['flex', 'inline-flex'].includes(parent?.display!) && !String(parent?.['flex-direction'] ?? 'row').startsWith('column'))
        throw Object.assign(new Error(`${table.label}: WebKit lays out a table that is a flex item with a horizontal border wider than its flex size by that border on its first layout (and at the flex size after a relayout); not modeled`), { code: 'U_LAYOUT_BROWSER' });
      throw Object.assign(new Error(`${table.label}: table layout is modeled as Chromium lays tables out; ${uaEngine} shares rowspan heights and column widths differently`), { code: 'U_LAYOUT_BROWSER' });
    }
    // Automatic layout equals the fixed one (measured) when content cannot widen a column: every cell
    // is empty or its content's min-content bound fits its px column, no spans or caption, and
    // at most one (empty) auto column, which needs an explicit table width; an auto width is the sum.
    const automatic = style['table-layout'] !== 'fixed';
    // The collapsing border model (CSS 2.2 §17.6.2) is laid out as the separated model with no spacing (#59): every
    // shared line puts half its width on each side, exactly (no pixel rounding), so a cell's border box runs from the
    // middle of one line to the middle of the next; the table's border is half of each outer line, its padding is
    // ignored, and its width is the sum of the columns (a content-box width). An outer line is the wider of the
    // table's border and the cells' (measured in Chromium, equal in Firefox; WebKit splits lines in whole pixels and
    // sizes the table by its border box, but tables are modeled as Chromium lays them out). A line inside is the widest
    // of the borders of the cells and rows on it. Modeled for solid px borders where each line has one width from end
    // to end; borders on row groups, other styles and a line whose width changes stay Unknown.
    if (style['border-collapse'] === 'collapse') {
      const none = (v: string) => ['0', '0px', 'none'].includes(String(v));
      const sides = ['top', 'right', 'bottom', 'left'];
      // The px widths of a box's four borders (solid, unless 0), one in every state it can be in.
      const bordersOf = (states: Styles[], label: string) => Object.fromEntries(sides.map(side => {
        const widths = states.map(st => {
          const w = String(st[`border-${side}`]), look = st[`$borderStyle-${side}`];
          // (hidden has no width of its own, but takes the shared line away from its neighbour.)
          if (look === 'hidden' || (!none(w) && look !== 'solid')) fail(`border-collapse: collapse with a ${look} border on ${label} is not modeled (only solid borders)`);
          if (!none(w) && !/^\d+(?:\.\d+)?px$/.test(w)) fail(`border-collapse: collapse with a ${w} border on ${label} is not modeled (px widths)`);
          return none(w) ? zero : px(w);
        });
        if (widths.some(w => cmp(w, widths[0]) !== 0)) fail(`border-collapse: collapse with borders that change on ${label} is not modeled (shared borders)`);
        return [side, widths[0] ?? zero];
      })) as Record<string, Rational>;
      // Each part inherits through its row and row group (a custom property set there may size a border). One hidden in
      // some states only has no one set of lines.
      type Part = { part: Box; states: Styles[]; at: Ancestor[] };
      const childrenOf = (parent: Part, tags: string[]): Part[] => (parent.part.children ?? []).filter(child => tags.includes(child.tag)).flatMap(child => {
        const states = parent.states.flatMap(from => styles(child, region, [...parent.at, { box: parent.part, style: from }], from, false, false).map(st => st.style)), shown = states.filter(st => st.display !== 'none');
        if (shown.length && shown.length < states.length) fail(`border-collapse: collapse with ${child.label} hidden in some states is not modeled (shared borders)`);
        return shown.length ? [{ part: child, states: shown, at: [...parent.at, { box: parent.part, style: parent.states[0] }] }] : [];
      });
      const own = bordersOf([style], table.label), drawn = (b: Record<string, Rational>) => sides.some(side => cmp(b[side], zero) !== 0);
      const widest = (...values: (Rational | undefined)[]) => values.reduce<Rational>((m, v) => v && cmp(v, m) > 0 ? v : m, zero);
      const half = (value: Rational) => `${lengthText(div(value, q('2')))}px`;
      const others = [...new Set(shown(table).map(child => child.tag))].filter(tag => tag !== 'caption');
      const sectionsOf = childrenOf({ part: table, states: [style], at: parents }, others);
      for (const { part, states } of sectionsOf) if (drawn(bordersOf(states, part.label))) fail(`border-collapse: collapse with a border on ${part.label} is not modeled (shared borders)`);
      const rows = sectionsOf.flatMap(section => childrenOf(section, ['tr'])).map(row => ({ row: row.part, borders: bordersOf(row.states, row.part.label),
        cells: childrenOf(row, ['td', 'th']).map(cell => ({ cell: cell.part, borders: bordersOf(cell.states, cell.part.label) })) }));
      let edges = own;
      if (drawn(own) || rows.some(row => drawn(row.borders) || row.cells.some(cell => drawn(cell.borders)))) {
        if (shown(table)[0]?.tag === 'caption') fail('border-collapse: collapse with borders and a caption is not modeled');
        if (!rows.length) fail('border-collapse: collapse with borders and no row shown is not modeled');
        if (rows.some(row => row.cells.some(({ cell }) => ((cell.colSpan ?? 1) as number) > 1 || ((cell.rowSpan ?? 1) as number) > 1))) fail('border-collapse: collapse with borders and colspan or rowspan is not modeled');
        const columns = rows[0]?.cells.length ?? 0;
        if (rows.some(row => row.cells.length !== columns)) fail('border-collapse: collapse with borders and rows of different lengths is not modeled');
        // A shared line is the widest of the borders on it. One whose width changes along the table is not modeled.
        const line = (widths: Rational[], at: Box) => { if (widths.some(w => cmp(w, widths[0]) !== 0)) fail(`border-collapse: collapse with cells with different borders along a line is not modeled (shared borders: ${at.label})`); return widths[0] ?? zero; };
        const across = Array.from({ length: rows.length + 1 }, (_, r) => { const above = rows[r - 1], below = rows[r];
          return line(Array.from({ length: columns }, (_, c) => widest(above ? above.borders.bottom : own.top, above?.cells[c].borders.bottom, below ? below.borders.top : own.bottom, below?.cells[c].borders.top)), (below ?? above).cells[0]?.cell ?? table); });
        const down = Array.from({ length: columns + 1 }, (_, c) =>
          line(rows.map(({ borders, cells }) => widest(...(c === 0 ? [own.left, borders.left] : [cells[c - 1].borders.right]), ...(c === columns ? [own.right, borders.right] : [cells[c].borders.left]))), rows[0].cells[Math.min(c, columns - 1)]?.cell ?? table));
        // (Right to left, the first cell is the right one: vertical lines of different widths are not modeled.)
        if (style.direction === 'rtl' && down.some(w => cmp(w, down[0]) !== 0)) fail('border-collapse: collapse with vertical lines of different widths in a right-to-left table is not modeled');
        for (const [r, { row, cells }] of rows.entries()) {
          row.$collapsed = Object.fromEntries(sides.map(side => [`border-${side}`, '0px']));
          for (const [c, { cell }] of cells.entries()) cell.$collapsed = { 'border-top': half(across[r]), 'border-bottom': half(across[r + 1]), 'border-left': half(down[c]), 'border-right': half(down[c + 1]) };
        }
        edges = { top: across[0], bottom: across[rows.length], left: down[0], right: down[columns] };
      }
      style = { ...style, 'border-spacing': '0', ...Object.fromEntries(sides.flatMap(side => [[`border-${side}`, half(edges[side])], [`padding-${side}`, '0']])) };
    }
    else if (style['border-collapse'] !== 'separate') fail(`border-collapse: ${style['border-collapse']} is not modeled`);
    if (style['inline-size'] === 'auto' && !automatic) fail('A fixed table needs an explicit inline-size');
    const caption = shown(table)[0]?.tag === 'caption' ? shown(table)[0] : null;
    const sections = shown(table).slice(caption ? 1 : 0);
    if (sections.some(section => !['thead', 'tbody', 'tfoot'].includes(section.tag))) fail('A modeled table holds an optional first caption, then thead, tbody and tfoot (no colgroup)');
    if (sections.findIndex(s => s.tag === 'tfoot') >= 0 && sections.findIndex(s => s.tag === 'tfoot') !== sections.length - 1) fail('tfoot must come last (it renders after the bodies)');
    const rows = sections.flatMap(section => shown(section));
    if (!rows.length || rows.some(row => row.tag !== 'tr' || !shown(row).length || shown(row).some(cell => !['td', 'th'].includes(cell.tag)))) fail('Every row is a tr of td/th cells');
    const spanOf = (cell: Box) => { if (cell.colSpan === 'dynamic' || cell.rowSpan === 'dynamic') fail('A dynamic colspan/rowspan decides the cells'); return (cell.colSpan as number | undefined) ?? 1; };
    const columns = shown(rows[0]).map(spanOf).reduce((a, b) => a + b, 0);
    // Occupancy: a rowspan cell takes its columns in the following rows of its row group.
    const taken = new Map();
    for (const section of sections) {
      const groupRows = shown(section);
      groupRows.forEach((row, r) => {
        let column = 0;
        const busy = (c: number) => taken.get(`${row.path}:${c}`);
        for (const cell of shown(row)) {
          while (busy(column)) column++;
          const n = spanOf(cell), down = (cell.rowSpan as number | undefined) ?? 1;
          if (r + down > groupRows.length) fail('A rowspan past the end of its row group is not modeled');
          for (let k = 0; k < down; k++) for (let c = column; c < column + n; c++) taken.set(`${groupRows[r + k].path}:${c}`, true);
          if (down > 1) cell.tableRowSpan = down;
          cell.tableAt = { column, row: rows.indexOf(row), span: n, down };
          column += n;
        }
      });
    }
    if (rows.some(row => Array.from({ length: columns + 1 }, (_, c) => taken.get(`${row.path}:${c}`)).filter(Boolean).length !== columns)) fail('Every row needs the same number of columns (cells, colspan and rowspan)');
    // A td/th restyled away from table-cell is wrapped in an anonymous cell (its spans no longer apply), and a
    // display: none cell removes its column: neither is the modeled grid.
    for (const row of rows) for (const cell of shown(row)) for (const cs of stylesOf(cell))
      if (cs.style.display !== 'table-cell') fail(`${cell.label} has display: ${cs.style.display}; a modeled table needs its cells as table-cell`);
    // A cell with children is laid out as a block container (tablePlacement), its vertical-align as align-content.
    // Baseline alignment must not move it: another vertical-align, or the
    // cell decides its row's height (the row's other cells are empty with an auto height, no rowspan in the table).
    const spanning = rows.some(row => shown(row).some(cell => ((cell.rowSpan ?? 1) as number) > 1));
    for (const [r, row] of rows.entries()) for (const cell of shown(row).filter(cell => (cell.children ?? []).length)) {
      const rowStyle = one(stylesOf(row));
      const cs = one(styles(cell, region, parents, rowStyle, false, false));
      if (cell.text) fail(`${cell.label} mixes text and child elements (inline formatting is not modeled)`);
      const alone = !spanning && shown(row).every(other => other === cell || (!other.text && !other.contract && !(other.children ?? []).length && one(styles(other, region, parents, rowStyle, false, false))['block-size'] === 'auto'));
      // baseline: a cell without line boxes takes its content bottom as baseline, and the row's baseline cells are
      // bottom-aligned at the row's top (measured; empty cells take no part): the only non-empty one sits at the top.
      const soleBaseline = cs['vertical-align'] === 'baseline' && !spanning && shown(row).every(other => other === cell || (!other.text && !other.contract && !(other.children ?? []).length) || one(styles(other, region, parents, rowStyle, false, false))['vertical-align'] !== 'baseline');
      if (soleBaseline) cell.tableBaselineTop = true;
      else if (cs['vertical-align'] === 'baseline' && !spanning) cell.tableBaselineGroup = { row: r, style: cs };
      else if (!['top', 'middle', 'bottom'].includes(cs['vertical-align']) && !(alone && cs['block-size'] === 'auto')) fail(`${cell.label} has vertical-align: ${cs['vertical-align']} with other baseline cells in its row; baseline alignment across cells is not modeled`);
      for (const child of cell.children) for (const c of styles(child, region, parents, cs, false, false)) {
        if (c.style.display === 'none') continue;
        if (!['block', 'grid', 'flex', 'inline-block', 'inline-flex', 'inline-grid'].includes(c.style.display) || c.style.position !== 'static' || c.style.float !== 'none') fail(`${child.label} in a table cell must be a static block-level box (block flow of inline content is not modeled)`);
      }
      cell.tableFlow = true;
    }
    // Several baseline cells with content: each baseline is padding-top + content height (no line boxes); with px
    // children the heights are constants, and each cell moves down by (largest baseline − its own).
    // (A line of text, a flex or grid container and a form control have baselines of their own, and margins move them.)
    const own = (value: unknown) => ['auto', 'none', '0', '0px'].includes(String(value));
    const bare = (node: Box, st: Styles, at: Ancestor[]): boolean => st.display === 'none' || (st.display === 'block' && st.position === 'static' && st.float === 'none' && !node.text && !node.contract && !node.inline?.length && !/^(?:input|select|textarea|button|meter|progress|details|fieldset)$/.test(String(node.tag))
      && own(st['min-block-size']) && own(st['max-block-size']) && (!st.$listItem || st['list-style-type'] === 'none') && !generatesInFlow(node, st, region, at)
      && ['margin-top', 'margin-bottom'].every(key => ['0', '0px'].includes(String(st[key]))) && (node.children ?? []).every(child => styles(child, region, [...at, { box: node, style: st }], st, false, false).every(c => bare(child, c.style, [...at, { box: node, style: st }]))));
    const contentHeight = (cell: Box) => (cell.children ?? []).map(child => {
      const cs = one(styles(child, region, parents, cell.tableBaselineGroup.style, false, false));
      if (cs.display === 'none') return zero;
      if (!/^\d+(?:\.\d+)?px$/.test(cs['block-size'])) fail(`${child.label}: baseline-aligned cells are modeled when their children have px heights`);
      if (!bare(child, cs, parents)) fail(`${child.label}: baseline-aligned cells are modeled when their children are empty blocks without vertical margins (their baseline is then the content's bottom)`);
      const edges = ['top', 'bottom'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
      return cs['box-sizing'] === 'content-box' ? add(px(cs['block-size']), edges) : px(cs['block-size']);
    }).reduce(add, zero);
    // Text cells: the first line's baseline is floor((L − (A + D)) / 2) + A with Chromium's rounded ascent A and
    // descent D (measured); an odd negative leading rounds ambiguously, so it is Unknown.
    for (const row of rows) {
      const rowStyle = one(stylesOf(row));
      for (const cell of shown(row).filter(cell => cell.text && !(cell.children ?? []).length && !cell.tableRowSpan)) {
        const cs = one(styles(cell, region, parents, rowStyle, false, false));
        if (cs['vertical-align'] !== 'baseline') continue;
        const metrics = cell.contract?.textMetrics, L = cell.contract?.font?.lineHeight;
        if (spanning || !metrics?.baseline || !L) fail(`${cell.label}: a baseline-aligned text cell needs font-derived text metrics (its first baseline)`);
        const leading = L! - metrics!.baseline!.ascent - metrics!.baseline!.descent;
        if (leading < 0 && leading % 2) fail(`${cell.label}: an odd negative leading rounds the baseline ambiguously`);
        cell.tableBaselineGroup = { row: rows.indexOf(row), style: cs, text: q(String(Math.floor(leading / 2) + metrics!.baseline!.ascent)) };
      }
    }
    for (const [r, row] of rows.entries()) {
      const group = shown(row).filter(cell => cell.tableBaselineGroup);
      if (!group.length) continue;
      const baselines = group.map(cell => add(px(cell.tableBaselineGroup.style['padding-top']), cell.tableBaselineGroup.text ? cell.tableBaselineGroup.text : contentHeight(cell)));
      const top = baselines.reduce((a, b) => cmp(a, b) >= 0 ? a : b);
      group.forEach((cell, i) => {
        cell.tableBaselineShift = sub(top, baselines[i]);
        // A moved cell with a fixed height could need a taller row (the table grows it, the grid would not): Unknown.
        if (cmp(cell.tableBaselineShift, zero) > 0 && cell.tableBaselineGroup.style['block-size'] !== 'auto') fail(`${cell.label}: a baseline-shifted cell with a fixed block-size is not modeled`);
      });
    }
    for (const box of [...sections, ...rows]) box.tablePart = true;
    // min/max sizes on a table cell have no defined effect in CSS 2.2 (§17.5.2). Measured in Chromium, Firefox and WebKit:
    // min/max-height do nothing (F43, dropped in css.ts); min/max-width do nothing in a fixed table, but in an automatic
    // table they bound the column (td { max-width: 20px } narrows a column of wrapping text). A table's min/max height is
    // spread over its rows (measured:
    // .t { min-height: 100px } makes 20px cells 100px). Neither is modeled.
    const sizeBound = (st: Styles, keys: string[]) => keys.find(key => st.$sources?.[key] && !['auto', 'none', '0', '0px'].includes(String(st[key])));
    const tableBound = sizeBound(style, ['min-block-size', 'max-block-size']);
    if (tableBound) fail(`${table.label}: ${tableBound} on a table spreads over its rows, which is not modeled; size the cells instead`);
    for (const row of rows) for (const rs of stylesOf(row)) for (const cell of shown(row)) for (const c of styles(cell, rs.region, parents, rs.style, false, false)) {
      const key = sizeBound(c.style, ['min-block-size', 'max-block-size', 'min-inline-size', 'max-inline-size']);
      if (key) fail(`${cell.label}: ${key} on a table cell sizes the column in ways that are not modeled (in an automatic table it bounds the column; in a fixed one it does nothing); give the cell a block-size or inline-size`);
    }
    // A row's or row group's height sets the rows' height (CSS 2.2 §17.5.3; measured: tr { height: 50px } makes 20px cells
    // a 50px row; its width does not change the columns, reported as inert below),
    // and its background paints under the cells; neither is modeled (rows lay out as display: contents).
    for (const part of [...sections, ...rows]) for (const ps of stylesOf(part)) {
      const sized = ['block-size', 'min-block-size', 'max-block-size'].find(key => ps.style.$sources?.[key] && !['auto', 'none', '0', '0px'].includes(String(ps.style[key])));
      if (sized) fail(`${part.label}: ${sized} on a table ${rows.includes(part) ? 'row' : 'row group'} sets the rows' height, which is not modeled; size the cells instead`);
      if (ps.style.$sources?.['background-color'] && !['transparent', 'rgba(0, 0, 0, 0)'].includes(String(ps.style['background-color'])) || (ps.style.$sources?.['background-image'] && ps.style['background-image'] !== 'none')) fail(`${part.label}: a table ${rows.includes(part) ? 'row' : 'row group'} background paints under its cells, which is not modeled; set the background on the cells`);
    }
    for (const row of rows) for (const cell of shown(row)) cell.tableCell = true;
    // Cells stretch to their row: a fixed block-size must be shared by the row's cells (a grid item would not stretch).
    for (const row of rows) {
      const rs = stylesOf(row);
      const heights = new Set(shown(row).filter(cell => !cell.tableRowSpan).map(cell => rs.flatMap(r => styles(cell, r.region, parents, r.style, false, false)).map(c => c.style['block-size']).join('|')));
      // With rowspan the rows become explicit tracks (the tallest cell) and cells stretch; otherwise a grid item would not.
      if (heights.size > 1 && !rows.some(row => shown(row).some(cell => cell.tableRowSpan))) fail('Cells of one row with different block-size values are not modeled (table cells stretch to the row)');
    }
    const [h, v = h] = String(style['border-spacing']).split(/\s+/).map(part => px(part));
    // (Firefox keeps the spacing of a hidden row; measured.)
    if (cmp(v, zero) !== 0 && sections.some(section => (section.children ?? []).length > shown(section).length)) fail('A hidden row in a table with border-spacing is not modeled (Firefox keeps its spacing)');
    // A rowspan cell is stretched over its rows; it must not size them (Chromium and grid distribute differently).
    for (const row of rows) for (const cell of shown(row).filter(cell => cell.tableRowSpan)) {
      const block = new Set(stylesOf(cell).map(c => c.style['block-size']));
      const empty = !cell.text && !cell.contract && !(cell.children ?? []).length;
      // An auto-height text cell whose height profile is known at its (constant) width counts as that height.
      const measured = cell.text && !(cell.children ?? []).length && cell.contract?.intrinsicBlockSize !== undefined;
      // Children that are blocks of a px block-size stack: the cell's content height is their sum. A child's own
      // content (text or children) does not change its px height; its overflow is that child's layout to check.
      const stackedHeight = () => {
        // tableAsGrid runs more than once (a probe pass, then the layout): the profiles are recollected each time.
        cell.stackedProfiles = [];
        if (cell.text || cell.contract || !(cell.children ?? []).length) return null;
        // A stack: blocks of a px block-size, measured auto-height text leaves, and auto-height one-column grids
        // (no gaps, implicit rows) that are stacks themselves. `side` is the horizontal edges from the cell inward.
        const stack = (node: Box, nodeStyle: Styles, ancestors: Ancestor[], side: Rational) => {
          let total = zero;
          for (const child of node.children) {
            if (child.tag === 'table' || child.tableCell) return null;
            const cs = one(styles(child, region, ancestors, nodeStyle, false, false));
            if (cs.display === 'none') continue;
            if (cs.position !== 'static' || !['block', 'flex', 'grid'].includes(cs.display) || ['margin-top', 'margin-bottom'].some(key => !['0', '0px'].includes(cs[key]))) return null;
            const edges = ['top', 'bottom'].map(key => add(px(cs[`padding-${key}`]), px(cs[`border-${key}`]))).reduce(add, zero);
            const sideEdges = add(side, ['left', 'right'].map(key => add(px(cs[`padding-${key}`]), px(cs[`border-${key}`]))).reduce(add, zero));
            if (/^\d+(?:\.\d+)?px$/.test(cs['block-size'])) { total = add(total, cs['box-sizing'] === 'content-box' ? add(px(cs['block-size']), edges) : px(cs['block-size'])); continue; }
            if (cs['block-size'] !== 'auto') return null;
            if (child.text && !(child.children ?? []).length && child.contract?.intrinsicBlockSize !== undefined) {
              // A line-count profile depends on the cell's width: measured later, with the column widths.
              if (typeof child.contract.intrinsicBlockSize === 'number') total = add(total, add(q(String(child.contract.intrinsicBlockSize)), edges));
              else cell.stackedProfiles!.push({ profile: child.contract.intrinsicBlockSize, edges, sideEdges });
              continue;
            }
            // A row flex (nowrap, items stretched): as tall as its tallest item, each a px height or a constant
            // measured text leaf.
            const itemHeight = (item: Box, itemStyle: Styles) => {
              const e = ['top', 'bottom'].map(key => add(px(itemStyle[`padding-${key}`]), px(itemStyle[`border-${key}`]))).reduce(add, zero);
              if (/^\d+(?:\.\d+)?px$/.test(itemStyle['block-size']) && !(item.children ?? []).length) return itemStyle['box-sizing'] === 'content-box' ? add(px(itemStyle['block-size']), e) : px(itemStyle['block-size']);
              if (itemStyle['block-size'] === 'auto' && item.text && !(item.children ?? []).length && typeof item.contract?.intrinsicBlockSize === 'number') return add(q(String(item.contract.intrinsicBlockSize)), e);
              return null;
            };
            const items = (child.children ?? []).map(item => ({ item, style: one(styles(item, region, [...ancestors, { box: child, style: cs }], cs, false, false)) })).filter(entry => entry.style.display !== 'none');
            if (cs.display === 'flex' && ['row', 'row-reverse'].includes(cs['flex-direction']) && cs['flex-wrap'] === 'nowrap' && !child.text && !child.contract && items.length) {
              const heights = items.map(({ item, style: itemStyle }) => ['margin-top', 'margin-bottom'].every(key => ['0', '0px'].includes(itemStyle[key])) ? itemHeight(item, itemStyle) : null);
              if (heights.some(h => h === null)) return null;
              total = add(total, add(heights.reduce((a, b) => cmp(a!, b!) >= 0 ? a : b)!, edges));
              continue;
            }
            // A grid with px rows only and every item in its declared cells: the rows and gaps are its height.
            if (cs.display === 'grid' && cs['grid-template-rows'] !== 'none' && !child.text && !child.contract) {
              let rowList, columnCount;
              try { rowList = gridTracks(cs['grid-template-rows']); columnCount = cs['grid-template-columns'] === 'none' ? 1 : gridTracks(cs['grid-template-columns']).length; } catch { return null; }
              if (rowList.some((t: TrackDefinition) => t.fixed === undefined) || items.length > rowList.length * columnCount || items.some(({ style: itemStyle }) => itemStyle['grid-row'] !== 'auto' || itemStyle['grid-column'] !== 'auto')) return null;
              const gap = ['0', 'normal'].includes(cs['row-gap']) ? zero : px(cs['row-gap']);
              total = add(total, add(add(rowList.map((t: TrackDefinition) => t.fixed).reduce(add, zero), mul(gap, q(rowList.length - 1))), edges));
              continue;
            }
            // One-column grids (implicit auto rows) and column flexes (nowrap, stretched items) of auto height stack their
            // items too, with a px row gap between them: an auto-height column flex has no free space to grow or shrink.
            const pxGap = ['0', '0px', 'normal'].includes(cs['row-gap']) ? zero : /^\d+(?:\.\d+)?px$/.test(cs['row-gap']) ? px(cs['row-gap']) : null;
            const oneColumn = cs.display === 'grid' && ['none', 'minmax(0,1fr)', '1fr', 'auto'].includes(String(cs['grid-template-columns']).replace(/\s+/g, '')) && cs['grid-template-rows'] === 'none' && ['auto', undefined].includes(cs['grid-auto-rows']) && pxGap !== null;
            const columnFlex = cs.display === 'flex' && cs['flex-direction'] === 'column' && cs['flex-wrap'] === 'nowrap' && ['normal', 'stretch'].includes(cs['align-items']) && pxGap !== null;
            if (child.text || child.contract || !(child.children ?? []).length || !(oneColumn || columnFlex)) return null;
            if (columnFlex && (child.children ?? []).some(item => { const st = one(styles(item, region, [...ancestors, { box: child, style: cs }], cs, false, false)); return !['auto', 'normal', 'stretch'].includes(st['align-self']) || st.order !== '0' || st['flex-basis'] !== 'auto'; })) return null;
            const inner = stack(child, cs, [...ancestors, { box: child, style: cs }], sideEdges);
            if (inner === null) return null;
            const shown = (child.children ?? []).filter(item => one(styles(item, region, [...ancestors, { box: child, style: cs }], cs, false, false)).display !== 'none').length;
            total = add(total, add(add(inner, mul(pxGap, q(Math.max(0, shown - 1)))), edges));
          }
          return total;
        };
        return stack(cell, style, [...parents, { box: cell, style }], zero);
      };
      const stacked = [...block][0] === 'auto' && !empty && !measured ? stackedHeight() : null;
      if (block.size !== 1 || !(([...block][0] === 'auto' && (empty || measured || stacked !== null)) || /^\d+(?:\.\d+)?px$/.test([...block][0]))) fail('A rowspan cell is modeled when it is empty, measured text or a stack of px-height blocks with block-size: auto, or has a px block-size');
      if ([...block][0] === 'auto' && measured) cell.tableMeasuredSpan = true;
      if (stacked !== null) cell.tableStackedSpan = stacked; else delete cell.stackedProfiles;
    }
    // The first row's cell widths decide the columns.
    function one(list: { region: Region; style: Styles }[]) { if (list.length !== 1) fail('Table styles that vary across viewport regions are not modeled'); return list[0].style; }
    const rowStyle = one(stylesOf(rows[0]));
    // A first-row cell spanning n columns gives each (w − (n − 1)·spacing) / n (measured).
    const percents = new Map();
    const widths = shown(rows[0]).flatMap(cell => {
      const cs = one(styles(cell, region, parents, rowStyle, false, false)), n = spanOf(cell);
      if (cs['inline-size'] === 'auto') return Array(n).fill(null);
      // A percentage (automatic layout only): the column's share of the table, collected below.
      if (automatic && /^\d+(?:\.\d+)?%$/.test(cs['inline-size'])) return Array(n).fill(null);
      // A % width (fixed layout, border-box, one column) is resolved below, as a share of the columns' width.
      if (!automatic && n === 1 && cs['box-sizing'] === 'border-box' && /^\d+(?:\.\d+)?%$/.test(cs['inline-size'])) {
        percents.set(cell.tableAt!.column, q(cs['inline-size'].slice(0, -1)));
        return [null];
      }
      if (!/^\d+(?:\.\d+)?px$/.test(cs['inline-size'])) fail(automatic ? 'Automatic table column widths must be px, a percentage or auto' : 'Fixed table column widths must be px or auto');
      const edges = ['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
      const w = cs['box-sizing'] === 'content-box' ? add(px(cs['inline-size']), edges) : px(cs['inline-size']);
      const each = div(sub(w, mul(h, q(n - 1))), q(n));
      if (cmp(each, zero) <= 0) fail('A spanning cell narrower than its inner spacing is not modeled');
      return Array(n).fill(each);
    });
    // % columns (measured in Chromium, Firefox and WebKit, test/table-fixed-percent.test.mjs): a % column is that share
    // of the columns' width (the content width less every border-spacing); auto columns split the rest equally; with
    // no auto column the columns share it in proportion to their %. As fr weights on the equivalent grid. % beside px,
    // or auto columns beside 100% or more, were not modeled.
    let percentTracks = null;
    if (percents.size) {
      if (widths.some(Boolean)) fail('A fixed table with both % and px column widths is not modeled');
      const total = [...percents.values()].reduce(add, zero), autos = columns - percents.size;
      if (autos && cmp(total, q(100)) >= 0) fail('Auto columns beside % columns of 100% or more are not modeled');
      if (cmp(total, zero) <= 0) fail('% table columns of 0% are not modeled');
      // Scale by the number of auto tracks so each can use the undivided remainder as an exact decimal.
      // With only percent tracks, scale their total to at least 1fr so the grid distributes the full width.
      const rest = sub(q(100), total);
      let scale = q(autos || 1);
      while (!autos && cmp(mul(total, scale), q(1)) < 0) scale = mul(scale, q(10));
      percentTracks = widths.map((_, column) => {
        const percent = percents.get(column);
        return `minmax(0, ${lengthText(percent ? mul(percent, scale) : rest)}fr)`;
      });
    }
    // Column widths of a px-wide fixed table are constants (as the grid resolves them): px columns share the content
    // width in proportion, or keep their px and auto columns split the rest equally.
    // Column widths as affine functions of the viewport: constants for a px width, or from the containing width for an
    // auto (stretched in a grid area) or 100% border-box table.
    const columnWidths = () => {
      if (percents.size) fail('A measured rowspan cell in a table with % columns is not modeled');
      const frame = ['left', 'right'].map(side => add(px(style[`padding-${side}`]), px(style[`border-${side}`]))).reduce(add, zero);
      let outer;
      if (!automatic && /^\d+(?:\.\d+)?px$/.test(style['inline-size'])) outer = scalar(style['box-sizing'] === 'content-box' ? add(px(style['inline-size']), frame) : px(style['inline-size']));
      else if (!automatic && style['box-sizing'] === 'border-box' && available?.inline && (style['inline-size'] === '100%' || (style['inline-size'] === 'auto' && parents.at(-1)?.style.display === 'grid'))) outer = available.inline;
      else fail('A measured rowspan cell needs a fixed table with a px, 100% or grid-stretched width (its width decides its height)');
      const content = diff(outer!, scalar(add(frame, mul(h, q(columns + 1)))));
      const fixed = widths.filter(Boolean).reduce(add, zero), autos = widths.filter(w => !w).length;
      if (clip(region, diff(scalar(fixed), content), true)) fail('A measured rowspan cell in a table narrower than its px columns is not modeled');
      return widths.every(Boolean) ? widths.map(w => times(content, div(w, fixed))) : widths.map(w => w ? scalar(w) : times(diff(content, scalar(fixed)), div(q(1), q(autos))));
    };
    function cellInner(cell: Box, cs: any) {
      const at = cell.tableAt, cols = columnWidths().slice(at!.column, at!.column + at!.span).reduce((a, b) => sum(a, b));
      return diff(sum(cols, scalar(mul(h, q(at!.span - 1)))), scalar(['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero)));
    }
    // The height of a line-count profile at an inner width (the caller splits the region at the profile's widths).
    function profileHeight(profile: any, inner: Expression) {
      if (typeof profile === 'number') return q(String(profile));
      probe?.push({ inner, thresholds: profile.map((e: any) => q(String(e.atLeastInlineSize))) });
      const width = evaluate(inner, sample(region));
      const entry = profile.filter((e: any) => cmp(q(String(e.atLeastInlineSize)), width) <= 0).at(-1);
      if (!entry || entry.blockSize === null) fail('The measured rowspan cell has no known height at its width');
      return q(String(entry.blockSize));
    }
    const stackedMin = (cell: Box, cs: Styles) => (cell.stackedProfiles ?? []).reduce((total: Rational, child: Box) => add(total, add(profileHeight(child.profile, diff(cellInner(cell, cs), scalar(child.sideEdges))), child.edges)), cell.tableStackedSpan);
    function measuredHeight(cell: Box, cs: any, r: number) {
      const at = cell.tableAt, cols = columnWidths().slice(at!.column, at!.column + at!.span).reduce((a, b) => sum(a, b));
      const inner = diff(sum(cols, scalar(mul(h, q(at!.span - 1)))), scalar(['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero)));
      const profile = cell.contract!.intrinsicBlockSize;
      if (typeof profile === 'number') return q(String(profile));
      // The caller splits the region at the profile's widths, so the entry is the same everywhere in it.
      probe?.push({ inner, thresholds: profile.map((e: any) => q(String(e.atLeastInlineSize))) });
      const width = evaluate(inner, sample(region));
      const entry = profile.filter((e: any) => cmp(q(String(e.atLeastInlineSize)), width) <= 0).at(-1);
      if (!entry || entry.blockSize === null) fail('The measured rowspan cell has no known height at its width');
      return q(String(entry.blockSize));
    }
    // With a rowspan the rows become explicit tracks: each row's other cells give its px height (border box).
    let rowTracks = null;
    if (rows.some(row => shown(row).some(cell => cell.tableRowSpan))) rowTracks = rows.map(row => {
      const own = shown(row).filter(cell => !cell.tableRowSpan);
      if (!own.length) return zero;
      const rowStyle = one(stylesOf(row));
      return own.map(cell => {
        const cs = one(styles(cell, region, parents, rowStyle, false, false));
        if (!/^\d+(?:\.\d+)?px$/.test(cs['block-size'])) fail('With rowspan, every row needs cells with a px block-size');
        const edges = ['top', 'bottom'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
        return cs['box-sizing'] === 'content-box' ? add(px(cs['block-size']), edges) : px(cs['block-size']);
      }).reduce((a, b) => cmp(a, b) >= 0 ? a : b);
    });
    // A taller rowspan cell grows its rows in proportion to their heights (all to the last row when they are 0),
    // each share floored to 1/64px and the rest to the last row (measured in Chromium). Spans may not overlap.
    if (rowTracks) {
      // Chromium's RowspanCell order (table_layout_algorithm_types.h, the legacy height-distribution order):
      // same rows → larger min block size first; a span enclosed in another first; else the lower start row.
      // It is not a strict weak order in general, so it is used only where it is consistent on these spans.
      const spans = rows.flatMap((row, r) => shown(row).filter(cell => cell.tableRowSpan).map(cell => {
        const cs = one(stylesOf(cell));
        const edges = ['top', 'bottom'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
        const min = cs['block-size'] !== 'auto' ? (cs['box-sizing'] === 'content-box' ? add(px(cs['block-size']), edges) : px(cs['block-size'])) : cell.tableMeasuredSpan ? add(measuredHeight(cell, cs, r), edges) : cell.tableStackedSpan !== undefined ? add(stackedMin(cell, cs), edges) : zero;
        return { cell, row, r, n: cell.tableRowSpan!, min };
      }));
      const inside = (a: { cell: Box; row: Box; r: number; n: number; min: Rational }, b: { cell: Box; row: Box; r: number; n: number; min: Rational }) => a.r >= b.r && a.r + a.n <= b.r + b.n;
      const before = (a: { cell: Box; row: Box; r: number; n: number; min: Rational }, b: { cell: Box; row: Box; r: number; n: number; min: Rational }) => a.r === b.r && a.n === b.n ? cmp(a.min, b.min) > 0 : inside(a, b) ? true : inside(b, a) ? false : a.r < b.r;
      for (const a of spans) for (const b of spans) for (const c of spans) if (before(a, b) && before(b, c) && !before(a, c)) fail('These rowspan cells have no consistent Chromium distribution order');
      for (const a of spans) for (const b of spans) if (a !== b && before(a, b) && before(b, a)) fail('These rowspan cells have no consistent Chromium distribution order');
      const ordered = [...spans].sort((a, b) => before(a, b) ? -1 : before(b, a) ? 1 : 0);
      for (const { cell, row, r, n } of ordered) {
        const cs = one(stylesOf(cell));
        if (cs['block-size'] === 'auto' && !cell.tableMeasuredSpan && cell.tableStackedSpan === undefined) continue;
        const edges = ['top', 'bottom'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
        const target = sub(spans.find(sp => sp.cell === cell)!.min, mul(v, q(n - 1)));
        const spanned = rowTracks.slice(r, r + n), total = spanned.reduce(add, zero);
        if (cmp(target, total) <= 0) continue;
        // Chromium's DistributeExcessBlockSizeToRows for a rowspan (rows here all have fixed heights, so none is
        // unconstrained): (1) rows after the first that start a rowspan share the excess equally; else (2) all rows
        // empty: the last takes it; else (3) the non-empty rows grow in proportion to their heights. Shares are
        // LayoutUnits (1/64px, truncated); the last receiving row takes the remainder.
        const floor64 = (value: Rational) => div(q(String(Math.floor(number(mul(value, q(64))) + 1e-9))), q(64));
        const excess = sub(target, total), grown = [...spanned];
        const starting = spanned.map((_, k) => k).filter(k => k > 0 && spans.some(other => other.r === r + k));
        const nonEmpty = spanned.map((h, k) => k).filter(k => cmp(spanned[k], zero) > 0);
        const share = (receivers: number[], weight: (() => Rational) | ((k: number) => Rational)) => {
          let given = zero;
          receivers.forEach((k, i) => {
            const part = i === receivers.length - 1 ? sub(excess, given) : floor64(weight(k));
            grown[k] = add(grown[k], part); given = add(given, part);
          });
        };
        if (starting.length) share(starting, () => div(excess, q(starting.length)));
        else if (!nonEmpty.length) share([n - 1], () => excess);
        else share(nonEmpty, (k: number) => div(mul(spanned[k], excess), total));
        rowTracks.splice(r, n, ...grown);
      }
      rowTracks = rowTracks.map(value => `${lengthText(value)}px`);
      // With explicit row tracks every cell stretches to its rows (its own height is in the track).
      for (const row of rows) for (const cell of shown(row)) cell.tableStretch = true;
    }
    // A caption sits outside the table box (above or below it, as wide as the table): an extra
    // grid row only when no border, padding or spacing separates the rows from the table edge.
    if (caption) {
      caption.tableCaption = { columns, rows: rows.length, side: one(styles(caption, region, parents, style, false, false))['caption-side'] };
    }
    let autoWidth = null, autoMinimum = null, contentTracks = null, contentShrink = null, sharedUpTo: Rational | null = null;
    if (automatic) {
      if (caption || rows.some(row => shown(row).some(cell => ((cell.colSpan ?? 1) as number) > 1 || cell.tableRowSpan))) fail('Automatic table layout is modeled without captions, colspan or rowspan');
      const rowStyles = rows.map(row => one(stylesOf(row)));
      // Percentage columns (CSS Tables 3 §3.10, as Chromium distributes them; measured equal in Firefox): a column's
      // percentage is its cells' largest, of the assignable width, for the column's border box whatever the box-sizing.
      const percentOf = (cs: Styles) => /^\d+(?:\.\d+)?%$/.test(String(cs['inline-size'])) ? q(String(cs['inline-size']).slice(0, -1)) : null;
      const rawPercents = Array(columns).fill(null);
      rows.forEach((row, r) => shown(row).forEach((cell, c) => {
        const p = percentOf(one(styles(cell, region, parents, rowStyles[r], false, false)));
        if (p && (!rawPercents[c] || cmp(p, rawPercents[c]) > 0)) rawPercents[c] = p;
      }));
      const columnPercents = clampPercents(rawPercents), percented = rawPercents.some(Boolean);
      // (Chromium keeps such a column at its content minimum, unlike an auto column; not measured in the others.)
      if (rawPercents.some((p, c) => p && !columnPercents[c])) fail('A column at 0% (as written, or left by the columns before it that reach 100%) is not modeled in automatic table layout');
      rows.forEach((row, r) => shown(row).forEach((cell, c) => {
        const cs = one(styles(cell, region, parents, rowStyles[r], false, false));
        if (rawPercents[c] && (widths[c] || /px$/.test(String(cs['inline-size'])))) fail(`${cell.label}: a column with both a percentage and a px width is not modeled in automatic table layout`);
      }));
      // An auto-width table needs every column's max-content (its percentage-implied maximum); a sized one only
      // needs it for the auto columns.
      const needsMax = (c: number) => !widths[c] && (!rawPercents[c] || style['inline-size'] === 'auto');
      // Content-sized columns: no px widths at all, and every non-empty cell a leaf with trusted min- and max-content
      // widths (minInlineSize, maxInlineSize). Each column's range is its cells' widest (plus the cell edges).
      // Px columns may join (Chromium's auto table layout, measured): their range is [content minimum, px].
      // A cell holding only one empty static block of a px width (an icon button, a swatch): its min- and max-content
      // width is that width (plus the block's px margins).
      const sizedChild = (cell: Box) => {
        if (cell.text || cell.contract || (cell.children ?? []).length !== 1) return null;
        const child = cell.children[0];
        if (child.text || child.contract || (child.children ?? []).length || child.inline?.length) return null;
        const sts = stylesOf(cell).flatMap(from => styles(child, from.region, parents, from.style, false, false));
        const widths = new Set(sts.map(st => st.style.display === 'block' && st.style.position === 'static' && /^\d+(?:\.\d+)?px$/.test(String(st.style['inline-size'])) && ['margin-left', 'margin-right'].every(k => ['0', '0px'].includes(String(st.style[k]))) && (st.style['box-sizing'] === 'border-box' || ['left', 'right'].every(side => ['0', '0px', 'ua'].includes(String(st.style[`padding-${side}`])) && ['0', '0px'].includes(String(st.style[`border-${side}`])))) ? st.style['inline-size'] : null));
        return widths.size === 1 && [...widths][0] ? px([...widths][0]!) : null;
      };
      const leafWith = (cell: Box, auto: boolean) => sizedChild(cell) !== null || (!(cell.children ?? []).length && cell.contract?.minInlineSize !== undefined && (!auto || cell.contract?.maxInlineSize !== undefined));
      const emptyCell = (cell: Box) => !cell.text && !cell.contract && !(cell.children ?? []).length;
      const holdsBoxes = (cell: Box) => !cell.text && !cell.contract && (cell.children ?? []).length > 0;
      const contentColumns = widths.some(w => !w) && rows.every(row => shown(row).every((cell, c) => emptyCell(cell) || holdsBoxes(cell) || leafWith(cell, needsMax(c)))) && (percented || widths.every(w => !w) || rows.some(row => shown(row).some((cell, c) => !widths[c] && !emptyCell(cell))));
      if (percented && !contentColumns) fail(`Percent columns in an automatic table are modeled when every cell is empty or a leaf with a min-content contract (minInlineSize${style['inline-size'] === 'auto' ? ' and maxInlineSize: the table\'s auto width depends on them' : ', and maxInlineSize in the auto columns'})`);
      let halfLines = false;
      const ranges = contentColumns ? Array.from({ length: columns }, (): { min: Rational; max: Rational; fixed?: Rational; percent?: any } => ({ min: zero, max: zero })) : null;
      rows.forEach((row, r) => shown(row).forEach((cell, c) => {
        const cs = one(styles(cell, region, parents, rowStyles[r], false, false));
        if (contentColumns) {
          const cellEdges = ['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
          if (cs['inline-size'] !== 'auto' && !percentOf(cs)) {
            if (!/^\d+(?:\.\d+)?px$/.test(cs['inline-size'])) fail('Automatic table column widths must be px, a percentage or auto');
            const w = cs['box-sizing'] === 'content-box' ? add(px(cs['inline-size']), cellEdges) : px(cs['inline-size']);
            if (!widths[c] || cmp(w, widths[c]) !== 0) fail('In automatic table layout every px width of a column must be the first row\'s');
          }
          if (style['border-collapse'] === 'collapse' && add(px(cs['border-left']), px(cs['border-right'])).d !== 1n) halfLines = true;
          if (widths[c]) ranges![c].fixed = widths[c];
          if (columnPercents[c]) ranges![c].percent = columnPercents[c];
          const sized = sizedChild(cell);
          if (sized === null && holdsBoxes(cell)) {
            // (The cell's own box: content plus padding and border. Its width is the column's, read above.)
            const { min, max } = frAutoMinimums(cell, { ...cs, display: 'block', 'inline-size': 'auto' }, region, parents, needsMax(c) ? true : 'min', 'table');
            if (cmp(min!, ranges![c].min) > 0) ranges![c].min = min!;
            if (max && cmp(max, ranges![c].max) > 0) ranges![c].max = max;
            return;
          }
          if (sized === null) { applies(cell, cs, region); intrinsicRead(cell); }
          const lo = add(sized ?? q(String(cell.contract?.minInlineSize ?? 0)), cellEdges), hi = add(sized ?? q(String(cell.contract?.maxInlineSize ?? 0)), cellEdges);
          if (cmp(lo, ranges![c].min) > 0) ranges![c].min = lo;
          if (cmp(hi, ranges![c].max) > 0) ranges![c].max = hi;
          return;
        }
        if (cs['inline-size'] !== 'auto') {
          if (!/^\d+(?:\.\d+)?px$/.test(cs['inline-size'])) fail('Automatic table column widths must be px or auto');
          const edges = ['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
          const w = cs['box-sizing'] === 'content-box' ? add(px(cs['inline-size']), edges) : px(cs['inline-size']);
          if (!widths[c] || cmp(w, widths[c]) !== 0) fail('In automatic table layout every px width of a column must be the first row\'s');
        }
        const empty = !cell.text && !cell.contract && !(cell.children ?? []).length;
        if (!empty) {
          if (!widths[c]) fail('An automatic table column without a px width is sized by its content');
          const edges = ['left', 'right'].map(side => add(px(cs[`padding-${side}`]), px(cs[`border-${side}`]))).reduce(add, zero);
          if (cell.contract?.minInlineSize === undefined || (cell.children ?? []).length || cmp(q(String(cell.contract.minInlineSize)), sub(widths[c], edges)) > 0)
            fail('In automatic table layout a cell needs a min-content bound (minInlineSize) that fits its px column');
        }
      }));
      const autos = widths.filter(w => !w).length;
      if (autos > 1 && !contentColumns) fail('Several auto columns share the extra width by content; not modeled');
      const edges = add(add(add(px(style['padding-left']), px(style['padding-right'])), add(px(style['border-left']), px(style['border-right']))), mul(h, q(columns + 1)));
      // An auto width stretches in a grid area (measured) and shrinks to fit at the root (block flow).
      const parentDisplay = parents.at(-1)?.style.display;
      if (style['inline-size'] === 'auto' && parentDisplay === 'flex') fail('An automatic table with an auto width in a flex container is sized by content');
      if (contentColumns) {
        const pxOf = (key: string) => /^(?:0|\d+(?:\.\d+)?px)$/.test(String(style[key])) ? px(style[key]) : null;
        for (const range of ranges!) { if (cmp(range.max, range.min) < 0) range.max = range.min; if (range.fixed && cmp(range.fixed, range.min) < 0) range.fixed = range.min; }
        if (style['inline-size'] === 'auto' && parentDisplay === 'flex') fail('An automatic table with an auto width in a flex container is sized by content');
        // An auto width outside a grid area shrinks to fit: as wide as the available width, at most its columns'
        // max-content widths plus its edges (a max-inline-size on the equivalent grid).
        if (style['inline-size'] === 'auto' && parentDisplay !== 'grid') {
          // With percentages the maximum grows so each percent column can take its share (Chromium's
          // ComputeGridInlineMinMax); at 100% beside other columns it is unbounded: the table takes the available width.
          const maximum = percented ? autoTableMaxContent(ranges!) : ranges!.map((range: any) => range.fixed ?? range.max).reduce(add, zero);
          if (maximum) {
            contentShrink = add(maximum, edges);
            // (Browsers differ on a content-box max-width of a table; 100% never caps a shrink-to-fit one.)
            const cap = pxOf('max-inline-size'), written = (key: string, none: string[]) => style[key] !== undefined && !none.includes(String(style[key]));
            if (written('max-inline-size', ['none']) && ((!cap && style['max-inline-size'] !== '100%') || style['box-sizing'] !== 'border-box')) fail(`max-width: ${style['max-inline-size']} on an automatic table with an auto width is not modeled (a px one with box-sizing: border-box is)`);
            if (written('min-inline-size', ['auto', '0', '0px']) && style['box-sizing'] !== 'border-box') fail('min-width on an automatic table with an auto width needs box-sizing: border-box');
            if (cap && cmp(cap, contentShrink) < 0) contentShrink = cap;
          }
        }
        // Browsers widen a table to what its columns need (measured); its parent reads the width it is written with.
        const least = add(ranges!.map(range => range.min).reduce(add, zero), style['box-sizing'] === 'content-box' ? mul(h, q(columns + 1)) : edges);
        const [written, most, floor] = ['inline-size', 'max-inline-size', 'min-inline-size'].map(pxOf);
        // WebKit splits an odd collapsed line in whole pixels, so a column's max-content width is up to half a pixel off, and
        // auto columns that share a wide table by those widths by as many times that (measured): up to one pixel at twice them.
        const sharing = ranges!.filter(range => !range.fixed && !range.percent);
        if (halfLines && sharing.length > 1 && uaEngine !== 'chromium')
          sharedUpTo = add(ranges!.map(range => range.fixed ?? zero).reduce(add, zero), mul(q(2), sharing.map(range => range.max).reduce(add, zero)));
        if ([written, most].some(w => w && cmp(w, least) < 0) && !(floor && cmp(floor, least) >= 0)) fail(`Its columns need ${lengthText(least)}px, more than its px width: browsers widen the table (give it that width)`);
        contentTracks = ranges!.map((range: any) => range.percent ? `-isle-auto-table-percent(${lengthText(range.min)},${lengthText(range.max)},${lengthText(range.percent)})` : range.fixed ? `-isle-auto-table-fixed(${lengthText(range.min)},${lengthText(range.fixed)})` : `-isle-auto-table(${lengthText(range.min)},${lengthText(range.max)})`).join(' ');
      } else if (style['inline-size'] === 'auto' && parentDisplay === 'grid') autoMinimum = widths.filter(Boolean).reduce(add, zero);
      else if (style['inline-size'] === 'auto') {
        if (autos) fail('An automatic table with an auto column needs an explicit inline-size');
        autoWidth = add(widths.reduce(add, zero), edges);
      } else autoMinimum = widths.filter(Boolean).reduce(add, zero);
    }
    const tracks = contentTracks ? contentTracks.split(' ') : percentTracks ? percentTracks : widths.every(Boolean) ? widths.map(w => `minmax(0, ${lengthText(w)}fr)`) : widths.map(w => w ? `${lengthText(w)}px` : 'minmax(0, 1fr)');
    const spacingEdges = { 'padding-left': add(px(style['padding-left']), h), 'padding-right': add(px(style['padding-right']), h), 'padding-top': add(px(style['padding-top']), v), 'padding-bottom': add(px(style['padding-bottom']), v) };
    // A content-box table's width includes the edge spacing (measured): the grid's content width is W − 2·spacing.
    let inlineSize = autoWidth ? `${lengthText(autoWidth)}px` : style['inline-size'];
    if (autoWidth || contentShrink) style = { ...style, 'box-sizing': 'border-box', ...(contentShrink ? { 'max-inline-size': `${lengthText(contentShrink)}px` } : {}) };
    else if (style['box-sizing'] === 'content-box') {
      if (!/^\d+(?:\.\d+)?px$/.test(inlineSize)) fail('A content-box fixed table needs a px inline-size');
      inlineSize = `${lengthText(sub(px(inlineSize), add(h, h)))}px`;
    }
    // A caption with border-spacing: the caption spans the table's full width while the rows are inset, so the
    // spacing becomes explicit gap tracks (h c1 h c2 h; v r1 v r2 v) and every cell an explicit grid area.
    // The table's border and padding surround the rows but not the caption (measured): they join the edge tracks.
    const edge = (side: string) => add(px(style[`padding-${side}`]), px(style[`border-${side}`]));
    if (caption && (cmp(h, zero) !== 0 || cmp(v, zero) !== 0 || ['left', 'right', 'top', 'bottom'].some(side => cmp(edge(side), zero) !== 0))) {
      const top = caption.tableCaption.side !== 'bottom', gapH = `${lengthText(h)}px`, gapV = `${lengthText(v)}px`, track = (value: Rational) => `${lengthText(value)}px`;
      const rowList = rowTracks ?? rows.map(() => 'auto');
      const rowTemplate = [track(add(edge('top'), v)), ...rowList.flatMap((t, i) => [t, i === rowList.length - 1 ? track(add(edge('bottom'), v)) : gapV])];
      // The caption is as wide as the table's border box; a content-box width excludes the border and padding.
      let width = style['inline-size'];
      if (style['box-sizing'] === 'content-box') {
        if (!/^\d+(?:\.\d+)?px$/.test(width)) fail('A content-box table with a caption needs a px inline-size');
        width = `${lengthText(add(px(width), add(edge('left'), edge('right'))))}px`;
      }
      const columnTemplate = [track(add(edge('left'), h)), ...tracks.flatMap((t, i) => [t, i === tracks.length - 1 ? track(add(edge('right'), h)) : gapH])];
      const noEdges = Object.fromEntries(['left', 'right', 'top', 'bottom'].flatMap(side => [[`padding-${side}`, '0'], [`border-${side}`, '0']]));
      caption.tableCaption = { ...caption.tableCaption, interleaved: { columns: 2 * columns + 1, row: top ? 1 : rowTemplate.length + 1 } };
      for (const row of rows) for (const cell of shown(row)) cell.tableArea = { column: 2 * cell.tableAt!.column + 2, span: 2 * cell.tableAt!.span - 1, row: (top ? 3 : 2) + 2 * cell.tableAt!.row, down: 2 * cell.tableAt!.down - 1 };
      return { ...style, ...noEdges, 'box-sizing': 'border-box', 'inline-size': width, display: 'grid', 'grid-template-columns': columnTemplate.join(' '), 'grid-template-rows': (top ? ['auto', ...rowTemplate] : [...rowTemplate, 'auto']).join(' '),
        'grid-auto-rows': 'auto', 'column-gap': '0px', 'row-gap': '0px', tableColumns: automatic ? null : widths.every(Boolean) ? widths.reduce(add, zero) : null,
        tableGaps: add(mul(h, q(columns + 1)), add(edge('left'), edge('right'))) };
    }
    const grid = { ...style, 'inline-size': inlineSize, display: 'grid', 'grid-template-columns': tracks.join(' '), 'grid-template-rows': rowTracks ? (caption ? (caption.tableCaption.side === 'bottom' ? [...rowTracks, 'auto'] : ['auto', ...rowTracks]).join(' ') : rowTracks.join(' ')) : 'none', 'grid-auto-rows': 'auto', 'column-gap': `${lengthText(h)}px`, 'row-gap': `${lengthText(v)}px`,
      ...Object.fromEntries(Object.entries(spacingEdges).map(([key, value]) => [key, `${lengthText(value)}px`])), tableColumns: automatic ? null : widths.every(Boolean) ? widths.reduce(add, zero) : null, tableGaps: mul(h, q(columns - 1)),
      ...(autoWidth ? { tableShrink: autoWidth } : {}), ...(autoMinimum ? { tableAutoMinimum: autoMinimum } : {}), ...(sharedUpTo ? { tableSharedUpTo: sharedUpTo } : {}) };
    return grid;
  }
  // The table's background paints the table box only, not its caption (measured): content of the
  // caption sees through the table's background.
  // The paint of a layer that a text's contrast reads (rules/contrast.ts, color/index.ts backdrop).
  function paintLayer(p: Paint) {
    return { color: p.color, backgroundColor: p.backgroundColor, backgroundImage: p.backgroundImage, opacity: p.opacity, filter: p.filter ?? 'none', position: p.position, ...(p.paintUnmodeled ? { paintUnmodeled: true } : {}) };
  }
  function captionBackdrop(parent: Ancestor, next: Box, paint: Paint) {
    return parent.box.tag === 'table' && next?.tableCaption ? { ...paint, backgroundColor: 'transparent', backgroundImage: 'none' } : paint;
  }
  // Cells fill their column (and span colspan columns); a caption is a full-width first or last row.
  // A bare Nfr column is minmax(auto, Nfr): its minimum is the largest minimum contribution of its single-span items
  // (Grid §6.6). Where every one is a known constant C the column is rewritten to minmax(Cpx, Nfr) (minmax(0, Nfr)
  // for 0), which the fr sizing (with its freezing loop) handles; otherwise Unknown.
  // own: the box as an ancestor of its items, with its content width where a container query may ask for it.
  // probe: instead, the min- and max-content widths (border box) of box itself: { min, max } (a flex item's content).
  // within: the layout that asked for the content widths ('flex' items; 'shrink-to-fit' for a fit-content box in block
  // flow or an absolute box with one inset), which the Unknown's wording and code name.
  /** The style with its automatic minimums in px, or (probe) the content widths themselves. */
  function frAutoMinimums(box: Box, style: Styles, region: Region, parents: Ancestor[], probe?: false, within?: string, own?: Ancestor): Styles;
  function frAutoMinimums(box: Box, style: Styles, region: Region, parents: Ancestor[], probe: true, within?: string): { min: Rational; max: Rational };
  function frAutoMinimums(box: Box, style: Styles, region: Region, parents: Ancestor[], probe: true | 'min' | 'max', within?: string): { min?: Rational; max?: Rational };
  function frAutoMinimums(box: Box, style: Styles, region: Region, parents: Ancestor[], probe: boolean | 'min' | 'max' = false, within = 'flex', self?: Ancestor): any {
    if (!probe && (!['grid', 'inline-grid'].includes(style.display) || style.$blockFlow)) return style;
    const source = String(style['grid-template-columns']);
    // repeat(auto-fill | auto-fit, …) takes no bare fr (invalid there); subgrid has no own tracks.
    if (!probe && (/auto-fill|auto-fit|subgrid/.test(source) || !/fr\b|\bauto\b|min-content|max-content|fit-content/.test(source))) return style;
    // (Named in the Unknown's wording: the columns sized from their items.)
    let columnWhat = 'a bare fr column (minmax(auto, fr))';
    const unknown = (why: string, needs?: { path: string; box: string; contract: string }[], fix = 'give it a px width or flex-basis') => { throw Object.assign(new Error(!probe ? `${box.label}: ${style.$implicitColumn ? 'the implicit column of a grid with no grid-template-columns' : columnWhat} ${why}; its minimum is not known`
      : within === 'table' ? `${box.label}: its content ${why}; the width of its column in an automatic table is not known (give the table table-layout: fixed)`
      : within === 'shrink-to-fit' ? `${box.label}: its content ${why}; its shrink-to-fit (fit-content) width is not known (give it a px width)`
      : `${box.label}: its content ${why}; its content width is not known (${fix})`), { code: !probe ? 'U_LAYOUT_GRID_FR' : within === 'table' ? 'U_LAYOUT_TABLE' : within === 'shrink-to-fit' ? 'U_LAYOUT_GEOMETRY' : 'U_LAYOUT_FLEX', box, region, ...(needs ? { needs } : {}) }); };
    let tokens; try { tokens = probe ? ['auto'] : expandTracks(source); } catch { return style; }
    const frOf = (token: string) => { const m = token.match(/^(\d+(?:\.\d+)?)fr$/) ?? token.match(/^minmax\(\s*auto\s*,\s*(\d+(?:\.\d+)?)fr\s*\)$/); return m ? m[1] : null; };
    const bare = tokens.map(frOf);
    // minmax(px, max-content | auto | min-content): the px width, grown by the free space up to its content's width.
    const pxFloor = (token: string) => /^minmax\(\s*(0|\d+(?:\.\d+)?px)\s*,\s*(max-content|auto|min-content)\s*\)$/.exec(token);
    const kindOf = (token: string) => token === 'auto' ? 'auto' : token === 'min-content' ? 'min' : token === 'max-content' ? 'max' : /^fit-content\(\s*\d+(?:\.\d+)?px\s*\)$/.test(token) ? 'fit' : pxFloor(token) ? 'floor' : null;
    const kinds = tokens.map(kindOf);
    if (!bare.some(Boolean) && !kinds.some(Boolean)) return style;
    if (!bare.some(Boolean)) columnWhat = 'a content-sized column (auto, min-content, max-content or fit-content())';
    else if (kinds.some(Boolean)) columnWhat = 'a content-sized or bare fr column';
    const ancestors = [...parents, self ?? { box, style }];
    // (gridItem: the style of a grid or flex item, blockified; false: in flow, as written.)
    // (Where they change, the error carries the parts of the range where they hold: the caller may solve each part.)
    const single = (target: Box, at: StyledBox[], inherited: Styles, gridItem = true) => { const list = styles(target, region, at, inherited, false, gridItem); const keys = new Set(list.map(x => JSON.stringify(x.style))); if (keys.size !== 1) { try { unknown(`has an item whose styles change across the viewport range (${target.label})`); } catch (error: any) { error.styleParts = list.map(x => x.region); throw error; } } return list[0].style; };
    const length = (value: string, what: string) => { if (value === 'ua') unknown(`has an item with UA ${what}`); if (['0', '0px'].includes(String(value))) return zero; if (!/^\d+(?:\.\d+)?px$/.test(String(value))) unknown(`has an item whose ${what} ${isSpacing(value) ? 'varies with the viewport' : `is ${value}`}`); return px(value); };
    const edges = (st: Readonly<Record<string, string>>) => ['left', 'right'].map(side => add(length(st[`padding-${side}`], 'padding'), length(st[`border-${side}`], 'border'))).reduce(add, zero);
    // A negative inline margin subtracts from the contribution (measured in Chromium, Firefox and WebKit); where
    // contributions are compared, the widest one, at least 0, wins.
    const margin = (value: string) => /^-\d+(?:\.\d+)?px$/.test(String(value)) ? sub(zero, px(String(value).slice(1))) : length(value, 'margin');
    const margins = (st: Readonly<Record<string, string>>) => ['left', 'right'].map(side => st[`margin-${side}`] === 'auto' ? zero : margin(st[`margin-${side}`])).reduce(add, zero);
    const negativeMargin = (st: any) => String(st['margin-left']).startsWith('-') || String(st['margin-right']).startsWith('-');
    const borderBox = (st: Readonly<Record<string, string>>, value: Rational) => st['box-sizing'] === 'content-box' ? add(value, edges(st)) : value;
    // A vw max-width caps only where the viewport is narrow enough: no wider content than that fraction of the narrowest
    // viewport is never capped (measured in Chromium, Firefox and WebKit); one that may be stays Unknown.
    // (A max-width below the padding and border does not shrink the border box under them: measured in Chromium,
    // Firefox and WebKit, padding 0 10px with max-width 10px is 20px wide.)
    const clampMax = (st: Readonly<Record<string, string>>, value: Rational | undefined) => {
      const m = st['max-inline-size']; if (m === 'none') return value;
      const vw = /^(\d+(?:\.\d+)?)vw$/.exec(String(m));
      if (vw) { if (cmp(value!, borderBox(st, mul(domain.min, div(q(vw[1]), q(100))))) <= 0) return value; unknown(`has an item whose max-width ${m} may cap its content width at the narrowest viewports`); }
      let v = borderBox(st, length(m, 'max-width')); if (cmp(v, edges(st)) < 0) v = edges(st); return cmp(value!, v) > 0 ? v : value;
    };
    // A ::before / ::after generated in flow adds its content to the box's (measured: an empty item with ::before
    // "Hello" is as wide as the text in Chromium, Firefox and WebKit); its width is not known here. Out of flow it adds
    // nothing. (A text leaf's measured contract may hold its generated text; the final layout checks that.)
    const generatesInFlow = (target: Box, st: Styles, at: Ancestor[]) => ['before', 'after'].some(kind => styles({ ...target, path: `${target.path}/${kind === 'before' ? -1 : (target.children ?? []).length}`, label: `${target.label}::${kind}`, children: [], pseudo: kind, origin: target }, region, at, st, false, false, new Set([`::${kind}`]))
      .some(c => !['none', 'normal', undefined].includes(c.style.content) && c.style.display !== 'none' && !['absolute', 'fixed'].includes(c.style.position)));
    const cyclicPercentage = (st: Readonly<Record<string, string>>) => String(st['inline-size']).includes('%');
    // (A button is not replaced: its content is laid out like a block's.)
    const replaced = new Set(['img', 'svg', 'iframe', 'video', 'audio', 'canvas', 'input', 'select', 'textarea', 'embed', 'object']);
    // The min-content (or max-content) width (border box) of a box, or Unknown.
    const minContent = (target: Box, st: Styles, at: Ancestor[], max = false): any => {
      if (target.tag === 'img' && st?.$untrustedImageRatio) untrustedImageRatio(target, st, region);
      if (replaced.has(target.tag)) unknown(`has a replaced or form element (${target.label}) without a px width${!probe && ['input', 'textarea'].includes(target.tag) ? ' (its default width is its automatic minimum; min-width: 0 lets it shrink)' : ''}`, isSizedField(target) ? [{ path: target.path, box: target.label, contract: 'control' }] : undefined,
        // (A px flex-basis alone does not decide a field's width: its default width is its automatic minimum.)
        ['input', 'textarea'].includes(target.tag) ? 'give it a px width, or a px flex-basis with min-width: 0' : undefined);
      // Inline-size containment (container-type: inline-size or size) sizes the box as if it were empty: its content adds
      // nothing to its min- or max-content width, or contain-intrinsic-width when it is a length (CSS Containment 2 §3.2,
      // CSS Sizing 4 §6; measured in Chromium, Firefox and WebKit, e2e/layout-grid-cyclic-percentage.spec.mjs). Only a
      // block, flow-root, flex or grid box without explicit columns is modeled: containment does not apply to
      // display: contents, a table or an inline box; a contained grid's explicit tracks count in Chromium and WebKit
      // but not in Firefox; a list item's marker and a button's content are laid out differently. auto <length> (a
      // remembered size) is not modeled. (contain: size / inline-size / strict is Unknown when parsed.)
      if (st['container-type'] === 'inline-size' || st['container-type'] === 'size') {
        const ok = (st.display === 'block' || st.display === 'flow-root' || st.display === 'flex' || (st.display === 'grid' && String(st['grid-template-columns']) === 'none'))
          && !st.$listItem && target.tag !== 'button' && !target.pseudo && !target.text && !target.inline?.length;
        if (ok) {
          const intrinsicWidth = String(st['contain-intrinsic-inline-size'] ?? 'none');
          if (intrinsicWidth === 'none') return edges(st);
          if (intrinsicWidth === '0' || /^\d+(?:\.\d+)?px$/.test(intrinsicWidth)) return add(intrinsicWidth === '0' ? zero : px(intrinsicWidth), edges(st));
          unknown(`has a contained box (${target.label}) with contain-intrinsic-width: ${intrinsicWidth}, whose width is not modeled`);
        }
        if (st.display !== 'contents') unknown(`has a box with container-type: ${st['container-type']} (${target.label}, display: ${st.display}) whose contained width is not modeled`);
      }
      if (target.text || target.inline?.length) {
        const key = max ? 'maxInlineSize' : 'minInlineSize';
        // A measured text contract carries its max-content width as textMetrics.width (or, unwrapped, its one width).
        // (The measured width is rounded up to six decimals, the precision of layout numbers.)
        const up = (v: any) => v === undefined ? undefined : Math.ceil(Number(v) * 1e6 - 1e-9) / 1e6;
        applies(target, st, region);
        intrinsicRead(target);
        const value = up(!max ? target.contract?.minInlineSize : target.contract?.maxInlineSize ?? target.contract?.textMetrics?.width ?? (['nowrap', 'one-line'].includes(target.contract?.wrap!) && target.contract?.font ? target.contract.minInlineSize : undefined));
        if (value === undefined) unknown(`has text without a ${max ? 'max' : 'min'}-content width (${target.label}; give it a ${key} contract)`, [{ path: target.path, box: target.label, contract: key }]);
        return add(q(String(value)), edges(st));
      }
      if (!target.pseudo && generatesInFlow(target, st, at)) unknown(`has generated content (${target.label}::before or ::after) whose width is not known`);
      // An aspect-ratio with an auto width: the width comes from the height through the ratio (measured: an empty
      // height:40px; aspect-ratio:2 child makes its content-sized flex item 80px wide in Chromium, Firefox and WebKit),
      // which is not derived here.
      if ((st['aspect-ratio'] ?? 'auto') !== 'auto' && (st['inline-size'] === 'auto' || cyclicPercentage(st))) unknown(`has a box with an aspect-ratio (${target.label}) whose width follows its height`);
      let kids = (target.children ?? []).filter((k: any) => !k.pseudo);
      // A details renders its first summary, and the rest only when open (as the final layout does); without a summary
      // the UA generates one, which is not modeled.
      if (target.tag === 'details') {
        const summary = kids.find((k: any) => k.tag === 'summary');
        if (target.detailsOpen === 'dynamic') unknown(`has a details (${target.label}) whose open state is decided at run time`);
        if (!summary) unknown(`has a details (${target.label}) without a summary (the UA generates one)`);
        if (target.detailsOpen !== true) kids = [summary!];
      }
      const inner = [...at, { box: target, style: st }];
      if (!kids.length && st.display !== 'grid') return edges(st);
      // A block whose children are all inline phrasing elements is folded into one text leaf by the final layout: one
      // element brings its own contract, several are sized by the block's contract. Measured the same way here.
      if (st.display === 'block' && !target.pseudo && kids.every((k: any) => phrasingTags.has(k.tag) && k.tag !== 'img' && !(k.children ?? []).length)) {
        const kss = kids.map((k: Box) => single(k, inner, st, false)), textual = (k: Box) => k.text || k.inline?.length;
        if (kss.every((ks: Styles) => ks.display === 'inline' && ks.position === 'static' && ks.float === 'none')) {
          if (kids.length === 1 && textual(kids[0]) && kids[0].contract && !target.contract) return minContent({ ...target, text: true, inline: kids, children: [], contract: kids[0].contract }, st, at, max);
          if (kids.length > 1 && kids.some(textual) && target.contract) return minContent({ ...target, text: true, inline: kids, children: [] }, st, at, max);
        }
      }
      if (['block', 'list-item'].includes(st.display)) {
        let widest = zero, bounded: any = null, inlineBefore = null;
        for (const kid of kids) {
          const ks = single(kid, inner, st); if (ks.display === 'none' || ['absolute', 'fixed'].includes(ks.position)) continue;
          // Inline-level siblings share a line: their widths add up, which is not modeled.
          const flow = single(kid, inner, st, false), inlineLevel = String(flow.display).startsWith('inline') && flow.float === 'none' && flow.position === 'static';
          if (inlineLevel && inlineBefore) unknown(`has inline-level children that share a line (${inlineBefore.label}, ${kid.label})`);
          inlineBefore = inlineLevel ? kid : null;
          let c; try { c = intrinsic(kid, ks, inner, max); } catch (error: any) { if (!error.atMost) throw error; if (!bounded || cmp(error.atMost, bounded.atMost) > 0) bounded = error; continue; }
          if (cmp(c, widest) > 0) widest = c;
        }
        if (bounded && cmp(bounded.atMost, widest) > 0) throw Object.assign(bounded, { atMost: undefined });
        return add(widest, edges(st));
      }
      // A flex row: single-line, the sum of its items' contributions; wrapping, the widest (min-content) or the sum
      // (max-content). flex-basis does not count in the contribution of an item that may grow and shrink (measured in
      // Chromium, Firefox and WebKit with flex: 1, 1 1 100px, 1 1 300px, two flex: 1 items, flex: 1 and 2). Chromium
      // clamps the contribution of one that may not grow by its basis from above, and of one that may not shrink from
      // below (CSS Flexbox §9.9.1), and Firefox and WebKit do not (a 60px item with flex-basis: 30px: 100px and 190px
      // max-content): not modeled.
      if (st.display === 'flex' && ['row', 'row-reverse'].includes(String(st['flex-direction']))) {
        const gap = ['normal', '0', '0px'].includes(String(st['column-gap'])) ? zero : length(st['column-gap'], 'column-gap');
        const items = kids.map((kid: Box) => [kid, single(kid, inner, st)]).filter(([, ks]: any) => ks.display !== 'none' && !['absolute', 'fixed'].includes(ks.position));
        if (items.some(([, ks]: any) => !['auto', 'content'].includes(String(ks['flex-basis'])) && !(Number(ks['flex-grow']) > 0 && Number(ks['flex-shrink']) > 0))) unknown(`has a flex item sized by flex-basis in ${target.label}`);
        // Negative margins add up in a single line and are clamped differently when wrapping (max-content: 0 in Firefox,
        // the other items in Chromium and WebKit; measured).
        const negative = items.find(([, ks]: any) => negativeMargin(ks)); if (negative) unknown(`has a flex item with a negative margin (${negative[0].label})`);
        const contributions = items.map(([kid, ks]: any) => intrinsic(kid, ks, inner, max));
        const wraps = st['flex-wrap'] !== 'nowrap';
        const total = contributions.reduce(add, mul(gap, q(String(Math.max(0, contributions.length - 1)))));
        const widest = contributions.reduce((m: Rational, c: Rational) => cmp(c, m) > 0 ? c : m, zero);
        return add(wraps && !max ? widest : total, edges(st));
      }
      // A single-line column flex container stacks its items: the widest contribution, as in a block (CSS Flexbox
      // §9.9.1; flex-basis sizes the block axis only). Measured in Chromium, Firefox and WebKit
      // (e2e/layout-grid-implicit-column.spec.mjs). A wrapping one has that same min-content width whatever its height; its
      // max-content width differs between them where a height can split its lines, and is not modeled.
      if (st.display === 'flex' && ['column', 'column-reverse'].includes(String(st['flex-direction'])) && (st['flex-wrap'] === 'nowrap' || !max)) {
        let widest = zero, bounded: any = null;
        for (const kid of kids) {
          const ks = single(kid, inner, st); if (ks.display === 'none' || ['absolute', 'fixed'].includes(ks.position)) continue;
          let c; try { c = intrinsic(kid, ks, inner, max); } catch (error: any) { if (!error.atMost) throw error; if (!bounded || cmp(error.atMost, bounded.atMost) > 0) bounded = error; continue; }
          if (cmp(c, widest) > 0) widest = c;
        }
        if (bounded && cmp(bounded.atMost, widest) > 0) throw Object.assign(bounded, { atMost: undefined });
        return add(widest, edges(st));
      }
      if (st.display === 'grid' && !st.$blockFlow) {
        const own = frAutoMinimums(target, st, region, at);
        // No explicit columns: one implicit auto column. Its max-content width is the widest max-content contribution
        // of its items; its min-content width the widest minimum contribution (Grid §6.6: an auto width with a
        // min-width is that min-width, a scroll container's automatic minimum is 0, otherwise the min-content
        // contribution). Measured in Chromium, Firefox and WebKit (e2e/layout-grid-implicit-column.spec.mjs).
        // repeat(auto-fill | auto-fit, …) has one track here, the available width being none: its px minimum, or, for the
        // cyclic min(L, 100%), what its items need, as an implicit auto column. (Measured in Chromium, Firefox and WebKit.)
        // A max-width or a min-width sets the number of tracks instead, and an auto-fit grid with no item has none.
        const autoRepeat = /^\s*repeat\(\s*auto-(fill|fit)\s*,(.*)\)\s*$/i.exec(String(own['grid-template-columns']));
        if (autoRepeat) {
          const [track, ...more]: any[] = tracks(autoRepeat[2].trim());
          const least = track.fixed ?? track.min;
          if (max || more.length || !least || cmp(least, zero) <= 0 || own['grid-auto-flow'] !== 'row' || own['grid-template-areas'] !== 'none') unknown(`has a nested repeat(auto-fill / auto-fit) grid (${target.label}) whose ${max ? 'max' : 'min'}-content width is not modeled`);
          if (st['max-inline-size'] !== 'none' || !['auto', '0', '0px'].includes(String(st['min-inline-size']))) unknown(`has a nested repeat(auto-fill / auto-fit) grid (${target.label}) with a max-width or a min-width, which sets how many tracks it has`);
          let items = 0;
          for (const kid of kids) {
            const ks = single(kid, inner, st); if (ks.display === 'none' || ['absolute', 'fixed'].includes(ks.position)) continue;
            items++;
            if (!/^(?:auto|1(?:\s*\/\s*span\s+1)?)$/.test(String(ks['grid-column']))) unknown(`has a nested grid item placed by grid-column: ${ks['grid-column']} (${kid.label})`);
          }
          if (!items && autoRepeat[1].toLowerCase() === 'fit') unknown(`has a nested repeat(auto-fit) grid (${target.label}) with no item, whose tracks collapse`);
          if (!track.minCap) return add(least, edges(st));
        }
        if (autoRepeat || String(own['grid-template-columns']) === 'none') {
          if (own['grid-template-areas'] !== 'none' || String(own['grid-auto-columns'] ?? 'auto') !== 'auto' || own['grid-auto-flow'] !== 'row') unknown(`has a nested grid (${target.label}) whose implicit columns are not modeled`);
          let widest = zero;
          for (const kid of kids) {
            const ks = single(kid, inner, st); if (ks.display === 'none' || ['absolute', 'fixed'].includes(ks.position)) continue;
            if (!/^(?:auto|1(?:\s*\/\s*span\s+1)?)$/.test(String(ks['grid-column']))) unknown(`has a nested grid item placed by grid-column: ${ks['grid-column']} (${kid.label})`);
            let c;
            if (max || ks['inline-size'] !== 'auto' || compressible(kid, ks, true)) c = intrinsic(kid, ks, inner, max, 'item');
            else {
              c = ks['min-inline-size'] !== 'auto' ? borderBox(ks, length(ks['min-inline-size'], 'min-width'))
                : ['hidden', 'auto', 'scroll'].includes(String(ks['overflow-x'])) ? zero : clampMax(ks, minContent(kid, ks, inner));
              if (cmp(c!, edges(ks)) < 0) c = edges(ks);
              c = add(c!, margins(ks));
            }
            if (cmp(c, widest) > 0) widest = c;
          }
          return add(widest, edges(st));
        }
        const gap = ['normal', '0', '0px'].includes(String(own['column-gap'])) ? zero : length(own['column-gap'], 'column-gap');
        const list = expandTracks(String(own['grid-template-columns']));
        let total = mul(gap, q(String(Math.max(0, list.length - 1))));
        // (An Unknown names the column as written, not as rewritten from its items.)
        const written = (i: number) => { try { return expandTracks(String(st['grid-template-columns']))[i] ?? 'auto'; } catch { return String(st['grid-template-columns']); } };
        for (let i = 0; i < list.length; i++) {
          const token = list[i];
          if (/^\d+(?:\.\d+)?px$/.test(token)) total = add(total, px(token));
          else if (!max && (kids.length === 0 || true)) { const m = token.match(/^minmax\(\s*(?:(\d+(?:\.\d+)?)px|0)\s*,\s*\d+(?:\.\d+)?fr\s*\)$/); if (!m) unknown(`has a nested grid column ${written(i)} (${target.label}) whose min-content width is not modeled`); if (m![1]) total = add(total, px(`${m![1]}px`)); }
          else if (max && !kids.length && /^minmax\(\s*0(?:px)?\s*,/.test(token)) continue;
          else unknown(`has a nested grid column ${written(i)} (${target.label}) whose max-content width is not modeled`);
        }
        return add(total, edges(st));
      }
      unknown(`has an item (${target.label}, display: ${st.display}) whose min-content width is not modeled`);
    };
    // A compressible box (CSS Sizing 3 §5.2.2): with a percentage width its min-content contribution is its padding and
    // border (and min-width); for an image, a percentage max-width does it too. Measured in Chromium, Firefox and WebKit
    // (checklist I66), which differ for a field with calc(), max() or an aspect-ratio, for other input types, for an item
    // of a grid that scrolls (a textarea does), and for a native select, narrower in WebKit ('at most').
    const compressible = (target: Box, st: Readonly<Record<string, string>>, item: boolean): boolean | 'at most' => {
      const width = String(st['inline-size']);
      if (target.pseudo || (item && String(st['overflow-x']) !== 'visible')) return false;
      if (target.tag !== 'img' && (st['aspect-ratio'] ?? 'auto') !== 'auto') return false;
      // (An img with no source is its alternative text, not a replaced box: not compressible in Chromium and Firefox.)
      if (target.tag === 'img' && !target.imageSize?.src && !target.imageSize?.srcset) return false;
      if (['img', 'video', 'canvas', 'iframe'].includes(target.tag)) return width.includes('%') || String(st['max-inline-size']).includes('%');
      if (!/^\d+(?:\.\d+)?%$/.test(width) && !(width.includes('%') && /^min\(\s*\d+(?:\.\d+)?(?:px|%)(?:\s*,\s*\d+(?:\.\d+)?(?:px|%))+\s*\)$/.test(width))) return false;
      if (target.tag === 'input') return ['text', 'search', 'email', 'password', 'tel', 'url', 'number'].includes(target.inputType!);
      if (item) return false;
      return target.tag === 'textarea' || (target.tag === 'select' && (st.appearance === 'none' || 'at most'));
    };
    // An svg at the 300px default width (no width, no viewBox ratio): its min-content contribution is 0 in Firefox and
    // 300px in Chromium and WebKit (measured, checklist I20); the max-content one is 300px in all three.
    const defaultSvg = (target: any, st: Readonly<Record<string, string>>) => { if (st.$svgDefaultWidth) unknown(`has an svg (${target.label}) at the 300px default width, whose min-content contribution differs between browsers (0 in Firefox); give it a width`); };
    // The min-content contribution of a block-level child: its px width or min-content width, clamped, plus margins.
    // nested: the child's containing block is a box sized from its content here, so a percentage width is cyclic
    // (false: a grid item of the grid itself, whose percentage resolves against its grid area: not modeled).
    const intrinsic = (target: Box, st: Readonly<Record<string, string>>, at: any[], max = false, nested: boolean | 'item' = true) => {
      let size;
      const compressed = nested && !max && compressible(target, st, nested === 'item');
      // fit-content contributes its min- and max-content widths, as auto does; min-content and max-content the one size
      // (CSS Sizing 3 §5.2; measured in Chromium, Firefox and WebKit).
      const keyword = String(st['inline-size']);
      if (compressed) size = edges(st);
      else if (keyword === 'auto' || keyword === 'fit-content') size = minContent(target, st, at, max);
      // A cyclic percentage width (100%, 50%, calc(50% + 10px)) of a non-replaced box, a <button> included, is auto for
      // its min- and max-content contributions (CSS Sizing 3 §5.2.1; measured in Chromium, Firefox and WebKit: a button
      // is not compressible there). A replaced element or form control that is not compressible above stays Unknown in
      // minContent.
      else if (nested && cyclicPercentage(st)) size = minContent(target, st, at, max);
      else if (keyword === 'min-content' || keyword === 'max-content') size = minContent(target, st, at, keyword === 'max-content');
      else { if (!max) defaultSvg(target, st); size = borderBox(st, length(st['inline-size'], 'width')); }
      if (!compressed || !String(st['max-inline-size']).includes('%')) size = clampMax(st, size);
      if (st['min-inline-size'] !== 'auto') { const m = borderBox(st, length(st['min-inline-size'], 'min-width')); if (cmp(m, size!) > 0) size = m; }
      size = add(size!, margins(st));
      if (compressed === 'at most') { try { unknown(`has a select (${target.label}) with a percentage width, narrower in WebKit in its native look`, undefined, 'give it appearance: none or a px width'); } catch (error: any) { throw Object.assign(error, { atMost: size }); } }
      return size;
    };
    // A grid item's minimum contribution (Grid §6.6).
    const minimum = (item: Box, st: Styles) => {
      let size;
      // A width that is not auto: its min-content contribution, the width clamped by max- and min-width (whatever the
      // overflow). Otherwise the item's used minimum: its min-width, 0 for a scroll container, or its content's
      // min-content width (measured in Chromium, Firefox and WebKit).
      if (compressible(item, st, true)) size = intrinsic(item, { ...st, 'margin-left': '0px', 'margin-right': '0px' }, ancestors, false, 'item');
      else if (st['inline-size'] !== 'auto') {
        defaultSvg(item, st); size = clampMax(st, borderBox(st, length(st['inline-size'], 'width')));
        if (st['min-inline-size'] !== 'auto') { const m = borderBox(st, length(st['min-inline-size'], 'min-width')); if (cmp(m, size!) > 0) size = m; }
      }
      else if (st['min-inline-size'] !== 'auto') size = borderBox(st, length(st['min-inline-size'], 'min-width'));
      else if (['hidden', 'auto', 'scroll'].includes(String(st['overflow-x']))) size = zero;
      else size = clampMax(st, minContent(item, st, ancestors));
      if (cmp(size!, edges(st)) < 0) size = edges(st);
      return add(size!, margins(st));
    };
    // probe 'min': only the min-content width is needed (a percentage flex-basis sets the base; the minimum caps it).
    if ((probe === 'min')) return { min: clampMax(style, minContent(box, style, parents)) };
    // probe 'max': only the max-content width (a clipping scroll container: its automatic minimum is zero).
    if ((probe === 'max')) return { max: minContent(box, style, parents, true) };
    // The max-content width is a flex base size, which max-width does not cap (Flexbox §9.2 C): the max-width clamps
    // only the hypothetical size (flexItem's maximum). The minimum (the content size suggestion) is capped (§4.5).
    if (probe) return { min: clampMax(style, minContent(box, style, parents)), max: minContent(box, style, parents, true) };
    const n = tokens.length, mins = tokens.map(() => zero), minContents = tokens.map(() => zero), maxContents = tokens.map(() => zero);
    const stretch = ['normal', 'stretch'].includes(String(style['justify-content'] ?? 'normal'));
    // A lone auto column that stretches ends at max(its minimum, the container): its growth limit (the items'
    // max-content widths) only bounds the growth the stretch then completes (Grid §12.6–12.7), so it is not needed.
    const loneStretch = n === 1 && kinds[0] === 'auto' && stretch;
    // A ::before / ::after in flow is a grid item too, whose width is not known here.
    if (generatesInFlow(box, style, parents)) throw Object.assign(new Error(`${box.label}: its ::before / ::after is generated in flow, a grid item that takes a cell of the grid; with columns sized from their items (${style.$implicitColumn ? 'none' : style['grid-template-columns']}), where it goes and how wide it is are not modeled`), { code: 'U_LAYOUT_GRID_FR', box, region });
    // Each item counts in the column the grid places it in, as the layout places it (place: Grid §8.5, named areas
    // and grid-row too). An item spanning a column sized from its items is not modeled.
    if (!/^row(?:\s+dense)?$/.test(String(style['grid-auto-flow'] ?? 'row'))) unknown('is not auto-placed by rows');
    // (The items as the layout has them: the children of a display: contents box in its place, in order-modified order.)
    // (Of an open details, its first summary and then the rest; of a closed one, only that summary.)
    const summary = box.tag === 'details' ? (box.children ?? []).find(k => k.tag === 'summary') : undefined;
    const childrenOf = (parent: Box) => parent !== box || !summary ? parent.children ?? [] : [summary, ...(box.detailsOpen === false ? [] : box.children!.filter(k => k !== summary))];
    const itemsOf = (parent: Box, inherited: Styles): { box: Box; style: Styles }[] => childrenOf(parent).filter(k => !k.pseudo && !k.anonymous).flatMap(item => {
      const st = single(item, ancestors, inherited);
      return st.display === 'contents' && !item.text && !item.contract ? itemsOf(item, st) : [{ box: item, style: st }];
    });
    const flow = itemsOf(box, style).filter(({ style: st }) => st.display !== 'none' && !['absolute', 'fixed'].includes(st.position)).sort((a, b) => Number(a.style.order) - Number(b.style.order));
    let placedItems: any;
    try {
      let explicitRows; try { explicitRows = String(style['grid-template-rows'] ?? 'none') === 'none' ? undefined : expandTracks(String(style['grid-template-rows'])).length; } catch { explicitRows = undefined; }
      placedItems = place(flow, n, { areas: parseAreas(style['grid-template-areas']), explicitRows, dense: /dense/.test(String(style['grid-auto-flow'] ?? '')) });
    } catch (error: any) { unknown(`has an item whose placement is not modeled (${error.message})`); }
    for (const { box: item, style: st, start, span } of placedItems) {
      const sized = Array.from({ length: span }, (_, k) => start + k).filter(c => bare[c] || kinds[c]);
      if (!sized.length) continue;
      if (span > 1) unknown(`has an item spanning ${span} columns (${item.label})`);
      const column = start;
      if (bare[column] || ['auto', 'fit'].includes(kinds[column]!)) { const c = minimum(item, st); if (cmp(c, mins[column]) > 0) mins[column] = c; }
      const floor = kinds[column] === 'floor' ? pxFloor(tokens[column])![2] : null;
      if (kinds[column] === 'min' || floor === 'min-content') { const c = intrinsic(item, st, ancestors, false, false); if (cmp(c, minContents[column]) > 0) minContents[column] = c; }
      if ((['max', 'auto', 'fit'].includes(kinds[column]!) && !loneStretch) || (floor && floor !== 'min-content')) { const c = intrinsic(item, st, ancestors, true, false); if (cmp(c, maxContents[column]) > 0) maxContents[column] = c; }
    }
    const rewritten = tokens.map((token, i) => {
      if (kinds[i] === 'floor') {
        const [, floor, to] = pxFloor(token)!, base = px(floor), content = to === 'min-content' ? minContents[i] : maxContents[i];
        return `-isle-content(${lengthText(base)},${lengthText(cmp(content, base) > 0 ? content : base)},${to === 'auto' && stretch ? 1 : 0})`;
      }
      if (bare[i]) return cmp(mins[i], zero) > 0 ? `minmax(${lengthText(mins[i])}px, ${bare[i]}fr)` : `minmax(0, ${bare[i]}fr)`;
      if (kinds[i] === 'min') return `${lengthText(minContents[i])}px`;
      if (kinds[i] === 'max') return `${lengthText(maxContents[i])}px`;
      if (kinds[i] === 'auto' || kinds[i] === 'fit') {
        let limit = cmp(maxContents[i], mins[i]) > 0 ? maxContents[i] : mins[i];
        if (kinds[i] === 'fit') { const cap = px(token.match(/\(\s*([^)]+?)\s*\)/)![1]); if (cmp(limit, cap) > 0) limit = cmp(cap, mins[i]) > 0 ? cap : mins[i]; }
        return `-isle-content(${lengthText(mins[i])},${lengthText(limit)},${kinds[i] === 'auto' && stretch ? 1 : 0})`;
      }
      return token;
    }).join(' ');
    return { ...style, 'grid-template-columns': rewritten };
  }
  function tablePlacement(box: Box, style: Styles) {
    if (box.tableCell && !box.tableFlow && style.display === 'table-cell' && box.tableBaselineShift) style = { ...style, 'padding-top': `${lengthText(add(px(style['padding-top']), box.tableBaselineShift))}px`, 'vertical-align': 'top' };
    if (box.tableFlow && style.display === 'table-cell') style = { ...style, display: 'block', ...(box.tableBaselineShift ? { 'padding-top': `${lengthText(add(px(style['padding-top']), box.tableBaselineShift))}px` } : {}), 'align-content': box.tableBaselineTop || box.tableBaselineShift ? 'start' : ({ middle: 'center', bottom: 'end' } as Record<string, any>)[style['vertical-align']] ?? 'start', $fromCell: true } as any;
    if (box.tableCell && (style.display === 'table-cell' || style.$fromCell) && box.tableArea) return { ...style, display: style.$fromCell ? style.display : 'block', 'inline-size': 'auto', ...(box.tableStretch ? { 'block-size': 'auto' } : {}), 'grid-column': `${box.tableArea.column} / span ${box.tableArea.span}`, 'grid-row': `${box.tableArea.row} / span ${box.tableArea.down}` };
    if (box.tableCaption?.interleaved && style.display === 'table-caption') return { ...style, display: 'block', 'grid-column': `1 / span ${box.tableCaption.interleaved.columns}`, 'grid-row': String(box.tableCaption.interleaved.row) };
    if (box.tableCell && style.$fromCell) return { ...style, 'inline-size': 'auto', ...(box.tableStretch ? { 'block-size': 'auto' } : {}), ...((box.colSpan as number) > 1 ? { 'grid-column': `span ${box.colSpan}` } : {}), ...(box.tableRowSpan ? { 'grid-row': `span ${box.tableRowSpan}` } : {}) };
    if (box.tableCell && style.display === 'table-cell') return { ...style, display: 'block', 'inline-size': 'auto', ...(box.tableStretch ? { 'block-size': 'auto' } : {}), ...((box.colSpan as number) > 1 ? { 'grid-column': `span ${box.colSpan}` } : {}), ...(box.tableRowSpan ? { 'grid-row': `span ${box.tableRowSpan}` } : {}) };
    if (box.tableCaption && style.display === 'table-caption') return { ...style, display: 'block', 'grid-column': `1 / span ${box.tableCaption.columns}`, 'grid-row': String(box.tableCaption.side === 'bottom' ? box.tableCaption.rows + 1 : 1) };
    return style;
  }
  // Rendered legend: display block, static, explicit px inline-size and block-size, no block margins.
  function renderedLegend(box: Box, style: Styles, region: Region, parents: Ancestor[]) {
    if (box.tag !== 'fieldset' || style.display === 'contents') return null;
    const legendBox = (box.children ?? []).find(child => child.tag === 'legend');
    if (!legendBox) return null;
    const states = styles(legendBox, region, parents, style, false, false);
    if (states.length !== 1) throw Object.assign(new Error('The legend style varies across viewport regions; the rendered legend needs one size'), { code: 'U_LAYOUT_LEGEND' });
    const ls = states[0].style;
    if (ls.display === 'none') return { box: legendBox, hidden: true, effectiveTop: px(style['border-top']) };
    if (ls.display !== 'block' || ls.position !== 'static' || ls.float !== 'none' || ['inline-size', 'block-size'].some(key => !/^\d+(?:\.\d+)?px$/.test(ls[key])) || !['0', '0px'].includes(ls['margin-top']) || !['0', '0px'].includes(ls['margin-bottom']) || ls['margin-left'] === 'auto' || ls['margin-right'] === 'auto')
      throw Object.assign(new Error('A rendered legend needs display: block, an explicit px inline-size and block-size and no block or auto margins (its width is otherwise shrink-to-fit)'), { code: 'U_LAYOUT_LEGEND' });
    const vertical = add(add(px(ls['padding-top']), px(ls['padding-bottom'])), add(px(ls['border-top']), px(ls['border-bottom'])));
    const horizontal = add(add(px(ls['padding-left']), px(ls['padding-right'])), add(px(ls['border-left']), px(ls['border-right'])));
    const blockSize = ls['box-sizing'] === 'content-box' ? add(px(ls['block-size']), vertical) : px(ls['block-size']);
    const inlineSize = ls['box-sizing'] === 'content-box' ? add(px(ls['inline-size']), horizontal) : px(ls['inline-size']);
    const top = px(style['border-top']);
    return { box: legendBox, style: ls, blockSize, inlineSize, vertical, horizontal, effectiveTop: cmp(blockSize, top) > 0 ? blockSize : top,
      // The legend sits at border-left + padding-left + margin-left; a thicker border is centred on it.
      offset: { inline: add(add(px(style['border-left']), px(style['padding-left'])), px(ls['margin-left'])), block: cmp(top, blockSize) > 0 ? div(sub(top, blockSize), q(2)) : zero } };
  }
  function placeLegend(rendered: any, origin: Axes, region: Region, ancestors: Ancestor[], emit: boolean) {
    if (rendered.hidden) return;
    const inline = scalar(rendered.inlineSize), block = scalar(rendered.blockSize);
    const legendOrigin = origin ? { inline: sum(origin.inline, scalar(rendered.offset.inline)), block: sum(origin.block, scalar(rendered.offset.block)) } : null;
    finish(rendered.box, rendered.style, region, inline, diff(inline, scalar(rendered.horizontal)), block, diff(block, scalar(rendered.vertical)),
      { inline, block, ...(legendOrigin ? { origin: legendOrigin } : {}) }, ancestors, emit);
  }
  let rootFontSize: Rational | null = null;
  // Safe-area insets: the declared ones under viewport-fit=cover (Unknown when not declared), else 0.
  const cover = /viewport-fit\s*=\s*cover/i.test(String(root.metaViewport ?? ''));
  setSafeArea(cover ? (options.safeArea ? { top: 0, right: 0, bottom: 0, left: 0, ...options.safeArea } : 'unknown') : null);
  unitContext.rootFontSize = null; setRootFontSize(null); uaResolved = resolveUAProfile(options.ua); setUAProfile(uaResolved); uaEngine = uaResolved?.engine; unitContext.heightKnown = Boolean(block && options.viewport.height);
  // A flex item's main size that a non-auto flex-basis replaces, when no automatic minimum reads it (flex.ts keeps
  // that case Unknown): the property, or null. The layout treats it as auto; finish() reports it as inert.
  function inertMainSize(style: Styles, box: Box, main: any) {
    const size = main === 'block' ? 'block-size' : 'inline-size';
    if (!style.$sources?.[size] || style[size] === 'auto' || ['auto', 'content'].includes(String(style['flex-basis']))) return null;
    const scroller = !['visible', 'clip'].includes(String(style['overflow-x'])) || !['visible', 'clip'].includes(String(style['overflow-y']));
    const empty = !(box.children ?? []).length && !box.text && !box.inline?.length;
    return style[`min-${size}`] !== 'auto' || scroller || empty ? size : null;
  }
  // An atomic inline replaced box (iframe, img, video, canvas, embed, object) that is the only in-flow content of a block
  // container (an ad tag's iframe, whitespace around it allowed) sits on a line box of its own, with the container's
  // strut: on the baseline (vertical-align: baseline) the line keeps the strut's part below the baseline under it, and
  // its part above when the box is shorter. Returns the margins that place it as a block in that line box ({margins}),
  // {reason} when the line is not decided, or {} when this is not that case. The strut is known with font-size 0 (it is
  // empty: all three engines), from the container's font contract with ascent and descent (Chromium: the baseline sits
  // A + floor((L − A − D) / 2) below the line top; measured), or as a whole line height for vertical-align top/bottom.
  // A % height of a block's content height where the block has a px height (no min or max height): px, or null.
  function percentOfHeight(cs: Styles, value: string) {
    const pxv = (v: string | null | undefined) => ['0', '0px', 'ua', undefined].includes(v === undefined ? undefined : String(v)) ? zero : /^\d+(?:\.\d+)?px$/.test(String(v)) ? px(String(v)) : null;
    if (!/^\d+(?:\.\d+)?%$/.test(String(value)) || !/^\d+(?:\.\d+)?px$/.test(String(cs['block-size'])) || !['auto', '0', '0px'].includes(String(cs['min-block-size'] ?? 'auto')) || String(cs['max-block-size'] ?? 'none') !== 'none') return null;
    const edges = ['top', 'bottom'].flatMap(side => [pxv(cs[`padding-${side}`]), pxv(cs[`border-${side}`])]);
    if (edges.includes(null)) return null;
    const h = px(cs['block-size']), content = cs['box-sizing'] === 'border-box' ? sub(h, edges.reduce(add as any, zero)!) : h;
    return mul(cmp(content, zero) > 0 ? content : zero, div(q(String(value).slice(0, -1)), q(100)));
  }
  // within: {contentInline, region} of the block, for an auto height from the image's ratio and a % or px width (a lower
  // bound of its height over the region decides whether the strut's ascent reaches above it).
  function lineBox(container: Box, cs: Styles, child: StyledBox, within: any) {
    const st = { ...child.style, ...child.style.$own }, tag = child.box.tag;
    if (!['iframe', 'img', 'video', 'canvas', 'embed', 'object'].includes(tag) || st.$inlineDisplay !== 'inline' || child.box.pseudo || container.text || (container.inline ?? []).length) return {};
    const pxv = (v: any) => String(v) === '0' || String(v) === 'auto' ? zero : /^-?\d+(?:\.\d+)?px$/.test(String(v)) ? px(String(v)) : null;
    if (container.whitespace && !['normal', 'nowrap'].includes(String(cs['white-space']))) return { reason: `white-space: ${cs['white-space']} keeps the white space around it, which makes lines of its own; that line layout is not modeled` };
    if (cs.direction === 'rtl') return { reason: 'its line in a right-to-left block is not modeled' };
    const align = String(cs['text-align'] ?? 'start'), ml = pxv(st['margin-left']), mr = pxv(st['margin-right']), mt = pxv(st['margin-top']), mb = pxv(st['margin-bottom']);
    if ([ml, mr, mt, mb].includes(null)) return { reason: 'its margins are not px lengths' };
    // (Always both sides, from its own margins: auto is 0 on an inline box (CSS 2 §10.3.1), and what an earlier pass
    // placed it with is not kept.)
    const horizontal = ['start', 'left', 'justify', 'ua', 'match-parent'].includes(align) ? { 'margin-left': `${lengthText(ml!)}px`, 'margin-right': `${lengthText(mr!)}px` } : ['center', 'right', 'end'].includes(align) && cmp(ml!, zero) === 0 && cmp(mr!, zero) === 0 ? (align === 'center' ? { 'margin-left': 'auto', 'margin-right': 'auto' } : { 'margin-left': 'auto', 'margin-right': '0px' }) : null;
    if (!horizontal) return { reason: `text-align: ${align} with horizontal margins on it is not modeled` };
    // Its outer height (margin box), when its height is a px length.
    // (auto is not 0 here: the height comes from the box, an aspect-ratio or the image, and is not a px length.)
    const bs = String(st['block-size'] ?? 'auto') === 'auto' ? null : /%$/.test(String(st['block-size'])) ? percentOfHeight(cs, st['block-size']) : pxv(st['block-size']), edges = ['top', 'bottom'].map(side => [pxv(st[`padding-${side}`]), pxv(st[`border-${side}`])]).flat();
    // (A min-height or max-height can change the used height after this: then it is not known here.)
    const bounded = !['auto', '0', '0px'].includes(String(st['min-block-size'] ?? 'auto')) || String(st['max-block-size'] ?? 'none') !== 'none';
    const outer = bs === null || bounded || edges.includes(null) ? null : add(add((st['box-sizing'] === 'border-box' ? bs : edges.reduce(add as any, bs))!, mt!), mb!);
    // An auto height from a ratio (the file's natural size, or aspect-ratio): the least outer height over the region, from
    // the least of its width and max-width (px, or % of the block's content width), and whether that is its height
    // everywhere (exact: one width, the same over the region). null where that is not known.
    const ratioHeight = (() => {
      if (outer !== null || bounded || edges.includes(null) || String(st['block-size'] ?? 'auto') !== 'auto' || !within) return null;
      const ratio = /^(?:auto\s+)?(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(String(st['aspect-ratio'] ?? 'auto'));
      if (!ratio || Number(ratio[1]) <= 0) return null;
      const inlineEdges = ['left', 'right'].map(side => [pxv(st[`padding-${side}`]), pxv(st[`border-${side}`])]).flat();
      if (inlineEdges.includes(null)) return null;
      const length = (v: any) => /^\d+(?:\.\d+)?%$/.test(String(v)) ? times(within.contentInline, div(q(String(v).slice(0, -1)), q(100))) : /^\d+(?:\.\d+)?px$/.test(String(v)) ? scalar(px(String(v))) : null;
      const widths = [length(st['inline-size']), ...(String(st['max-inline-size'] ?? 'none') !== 'none' ? [length(st['max-inline-size'])] : [])];
      if (widths.includes(null)) return null;
      const least = (list: Rational[]) => list.reduce((a, b) => cmp(a, b) <= 0 ? a : b);
      const values = widths.map(x => within.region.vertices.map((v: Point) => evaluate(x!, v)));
      // (The content width: a border-box width less the inline padding and border.)
      const content = least(values.map(least).map(x => st['box-sizing'] === 'border-box' ? sub(x, inlineEdges.reduce(add as any, zero)!) : x));
      const height = cmp(content, zero) > 0 ? div(mul(content, q(ratio[2])), q(ratio[1])) : zero;
      // (A min-width only raises it: still a least height, but not exact.)
      const exact = values.length === 1 && values[0].every((x: Rational) => cmp(x, values[0][0]) === 0) && ['auto', '0', '0px'].includes(String(st['min-inline-size'] ?? 'auto'));
      return { least: add(add(edges.reduce(add as any, height)!, mt!), mb!), exact };
    })();
    // (known: its outer height; least: no more than it, anywhere in the region.)
    const known = outer ?? (ratioHeight?.exact ? ratioHeight.least : null), least = outer ?? ratioHeight?.least ?? null;
    const va = String(st['vertical-align'] ?? 'baseline'), size = pxv(cs['font-size']), lh = String(cs['line-height']);
    const font = container.contract?.font;
    // The strut: its parts above and below the baseline, or null.
    let strut = null, lineHeight = null;
    if (size !== null && cmp(size, zero) === 0 && (lh === 'normal' || /^\d+(?:\.\d+)?$/.test(lh))) strut = { above: zero, below: zero };
    else if (font?.ascent !== undefined && !textFontMismatch(cs, font, options.defaultFontSize)) {
      if (uaEngine && uaEngine !== 'chromium') return { reason: `${uaEngine === 'webkit' ? 'WebKit' : 'Firefox'} places the baseline with unrounded font metrics, which the font contract does not give` };
      const L = q(String(font.lineHeight)), A = q(String(font.ascent)), D = q(String(font.descent));
      const above = add(A, q(String(Math.floor(Number(number(sub(sub(L, A), D))) / 2))));
      strut = { above, below: sub(L, above) };
    }
    if (strut) lineHeight = add(strut.above, strut.below);
    else if (size !== null && /^\d+(?:\.\d+)?px$/.test(lh)) lineHeight = px(lh);
    else if (size !== null && /^\d+(?:\.\d+)?$/.test(lh)) lineHeight = mul(q(lh), size);
    const max = (a: Rational, b: Rational) => cmp(a, b) >= 0 ? a : b;
    // ($strutGap: the strut's part below the baseline, empty line space under the box: judged by its consequence where it
    // reaches past a box of definite height, strutOverflow.)
    const done = (offset: Rational, gap: Rational) => ({ margins: { ...horizontal, 'margin-top': `${lengthText(add(mt!, offset))}px`, 'margin-bottom': `${lengthText(add(mb!, gap))}px`, ...(cmp(gap, zero) > 0 ? { $strutGap: `${lengthText(gap)}px` } : {}) } });
    if (strut && cmp(strut.above, zero) <= 0 && cmp(strut.below, zero) <= 0 && ['baseline', 'top', 'bottom', 'middle'].includes(va)) return done(zero, zero);
    if (va === 'baseline' && strut) {
      if (cmp(strut.above, zero) > 0 && known === null && least !== null && cmp(least, strut.above) >= 0) return done(zero, max(strut.below, zero));
      if (cmp(strut.above, zero) > 0 && known === null) return { reason: bounded ? `its min-height (${st['min-block-size']}) or max-height (${st['max-block-size']}) can change its height, so whether the strut's ascent reaches above it is not known` : 'its height is not a px length, so whether the strut\'s ascent reaches above it is not known' };
      return done(cmp(strut.above, zero) > 0 && cmp(known!, strut.above) < 0 ? sub(strut.above, known!) : zero, max(strut.below, zero));
    }
    if (['top', 'bottom'].includes(va) && lineHeight !== null && least !== null && cmp(least, lineHeight) >= 0) return done(zero, zero);
    if (['top', 'bottom'].includes(va)) return { reason: `vertical-align: ${va} in a line ${lineHeight === null ? 'whose height depends on the font (line-height: normal)' : 'taller than it'} is not modeled` };
    return { reason: `it sits on the baseline of ${container.label}'s line, which keeps room for the font's descent below it (a few px, depending on the font and line-height), and that is not known. Give it display: block or vertical-align: top (with a px line-height no taller than it), set font-size: 0 on ${container.label}, or declare ${container.label}'s font with its ascent and descent (a font contract)` };
  }
  // A link (an inline box: a, span) around one image, as the only content of a block container: the banner pattern
  // (<div><a href><img></a></div>). The link adds nothing to the line where its strut is the block's (the same font
  // and line-height, vertical-align: baseline) and it has no padding, border or margin: the image sits on the block's
  // line as the block's own child would (lineBox), and the link's box spans the image's margin box across the line (its
  // hit area). The image's containing block stays the block: a % width becomes the link's (the link is that wide, the
  // image 100% of it) and a % height resolves against the block's px height. Returns {margins} for the link with
  // {inner} for the image, {reason}, or null when this is not that case. Measured in Chromium, Firefox and WebKit
  // (e2e/layout-inline-link-image.spec.mjs).
  function lineWrapper(container: Box, cs: Styles, kid: StyledBox, region: Region, ancestors: Ancestor[], within: any) {
    const ks = kid.style, own = { ...ks, ...ks.$own }, wrap = kid.box;
    if (ks.$inlineDisplay !== 'inline' || wrap.pseudo || wrap.text || (wrap.inline ?? []).length || container.text || (container.inline ?? []).length) return null;
    const replaced = ['iframe', 'img', 'video', 'canvas', 'embed', 'object'];
    if (replaced.includes(wrap.tag) || ['svg', 'input', 'button', 'select', 'textarea', 'picture'].includes(wrap.tag)) return null;
    const kids = wrap.children ?? [];
    if (kids.length !== 1 || !replaced.includes(kids[0].tag)) return null;
    const image = kids[0], why = (text: string) => ({ reason: `${wrap.label} wraps ${image.label} on ${container.label}'s line, but ${text}` });
    const zeroLength = (v: any) => ['0', '0px', 'ua'].includes(String(v ?? '0'));
    const edge = ['top', 'right', 'bottom', 'left'].flatMap(side => [`padding-${side}`, `border-${side}`, `margin-${side}`]).find(key => !zeroLength(own[key]) && !(key.startsWith('margin') && String(own[key]) === 'auto'));
    if (edge) return why(`it has ${edge}: ${own[edge]}, which is part of the line; that is not modeled`);
    if (own.position !== 'static' || own.float !== 'none') return why(`it is position: ${own.position}${own.float !== 'none' ? `, float: ${own.float}` : ''}; that is not modeled`);
    const font = ['font-family', 'font-size', 'line-height', 'font-style', 'font-weight'].find(key => String(own[key]) !== String(cs[key]));
    if (font) return why(`its ${font} (${own[font]}) is not ${container.label}'s (${cs[font]}): its own strut changes the line, which is not modeled`);
    if (String(own['vertical-align'] ?? 'baseline') !== 'baseline') return why(`it has vertical-align: ${own['vertical-align']}, which moves it on the line; that is not modeled`);
    if (wrap.whitespace && !['normal', 'nowrap'].includes(String(own['white-space']))) return why(`white-space: ${own['white-space']} keeps the white space around the image; that is not modeled`);
    const list = styles(image, region, [...ancestors, { box: wrap, style: ks, names: [] }], ks, false, true);
    if (new Set(list.map(x => JSON.stringify(x.style))).size !== 1) return why(`${image.label}'s styles change across the viewport range`);
    const is = list[0].style, io = { ...is, ...is.$own };
    if (is.display === 'none' || is.position !== 'static' || is.float !== 'none') return why(`${image.label} is not in flow on that line`);
    if (['min-block-size', 'max-block-size', 'min-inline-size'].some(key => /%/.test(String(io[key])))) return why(`${image.label} has a % min or max size, whose containing block is ${container.label}, not the link; that is not modeled`);
    const pxv = (v: any) => /^-?\d+(?:\.\d+)?px$/.test(String(v)) ? px(String(v)) : zeroLength(v) || String(v) === 'auto' ? zero : null;
    // A % height: of the block's px height, else Unknown (in the browsers it would be auto; the link's height is auto).
    let height: Record<string, any> = {};
    if (/%$/.test(String(io['block-size']))) {
      const used = percentOfHeight(cs, io['block-size']), text = used === null ? null : decimal(used);
      if (text === null) return why(`its % height (${io['block-size']}) is of ${container.label}'s height, which is not a px length here`);
      height = { 'block-size': `${text}px` };
    }
    const placed: any = lineBox(container, cs, { box: image, style: { ...is, ...height, $own: { ...is.$own, ...(height['block-size'] ? { 'block-size': height['block-size'] } : {}) } } }, within);
    if (placed.reason) return placed;
    if (!placed.margins) return why(`${image.label} is not an inline image on it`);
    // A % width: the link is that wide (of the block), the image fills it. Its horizontal margins, padding and border
    // would make the link wider than the %: not modeled.
    const width = String(io['inline-size']), percent = /%$/.test(width);
    if (percent && ['left', 'right'].some(side => !zeroLength(io[`margin-${side}`]) && String(io[`margin-${side}`]) !== 'auto' || (io['box-sizing'] !== 'border-box' && (!zeroLength(io[`padding-${side}`]) || !zeroLength(io[`border-${side}`])))))
      return why(`${image.label} has a % width (${width}) with horizontal margins, or padding and border outside it; that is not modeled`);
    // max-width: 100% (of the block): the link is capped instead, at the image's width (a % one, a px one, or its file's
    // natural width), and the image fills it. Any other % max-width stays Unknown.
    const maxWidth = String(io['max-inline-size'] ?? 'none'), capped = maxWidth === '100%';
    if (/%/.test(maxWidth) && !capped) return why(`${image.label} has max-width: ${maxWidth}, of ${container.label}'s width, not the link's; that is not modeled`);
    const flat = ['left', 'right'].every(side => (zeroLength(io[`margin-${side}`]) || String(io[`margin-${side}`]) === 'auto') && zeroLength(io[`padding-${side}`]) && zeroLength(io[`border-${side}`]));
    const natural = String(io['inline-size']) === 'auto' && String(io['block-size']) === 'auto' && is.$imageRatio?.basis === 'file' && image.imageSize?.srcset === undefined ? `${is.$imageRatio.width}px` : null;
    const fixedWidth = /^\d+(?:\.\d+)?px$/.test(width) ? width : natural;
    if (capped && !(flat && (percent || fixedWidth))) return why(`${image.label} has max-width: 100% (of ${container.label}'s width) with a width that is not a % or px length (or its file's), or with horizontal margins, padding or border; that is not modeled`);
    const m = placed.margins, centred = m['margin-left'] === 'auto';
    const link = { 'margin-left': centred ? 'auto' : '0px', 'margin-right': centred ? m['margin-right'] : '0px', 'margin-top': '0px', 'margin-bottom': '0px', 'inline-size': percent ? width : capped ? fixedWidth : 'fit-content',
      'min-inline-size': 'auto', 'max-inline-size': capped ? '100%' : 'none', 'block-size': 'auto', 'min-block-size': 'auto', 'max-block-size': 'none', 'aspect-ratio': 'auto', $lineWrapper: image.path, ...(m.$strutGap ? { $strutGap: m.$strutGap } : {}) };
    const inner = { 'margin-left': centred ? '0px' : m['margin-left'], 'margin-right': centred ? '0px' : m['margin-right'], 'margin-top': m['margin-top'], 'margin-bottom': m['margin-bottom'], ...height, ...(percent || capped ? { 'inline-size': '100%', 'max-inline-size': 'none' } : {}) };
    return { margins: link, inner: { path: image.path, style: inner } };
  }
  // An image alone on the line of a block container (lineBox, or in a link: lineWrapper), on the baseline: the line
  // keeps the strut's descent under it ($strutGap), empty line space. Where nothing can paint there, the part of the
  // line past a box of definite height is judged by its consequence, not as content that does not fit (checklist I41):
  // nothing to see where the box hides it or shows it, but it still grows the scroll range of whichever scroller holds
  // it (the box itself, or an ancestor or the page: judgeOverhangs). Measured in Chromium, Firefox and WebKit
  // (e2e/layout-strut-overflow.spec.mjs): a background, box-shadow or outline on the link and a list marker paint
  // there (they keep the error); text-decoration and text-shadow on a line without text paint nothing.
  // Returns the gap (px), or null where this is not that case. W_LAYOUT_IMAGE_BASELINE_GAP names the gap in every case.
  function strutOverflow(box: Box, style: Styles, placed: any) {
    if (placed.length !== 1) return null;
    const item = placed[0], st = item.style;
    if (!st.$lineBox || !st.$strutGap || item.box.pseudo) return null;
    const image = st.$lineWrapper ? (item.box.children ?? [])[0] : item.box;
    if (!image || image.tag !== 'img') return null;
    if (!layoutWarnings.some(w => w.code === 'W_LAYOUT_IMAGE_BASELINE_GAP' && w.path === image.path)) return null;
    // The link around it paints its content area, which reaches into the descent (measured): no background, shadow
    // or outline on it, and no paint the analysis cannot read.
    if (st.$lineWrapper) {
      const none = (v: string | null | undefined) => ['none', undefined].includes(v === undefined ? undefined : String(v));
      if (backgrounded(st) || !none(st['box-shadow']) || !(none(st['outline-style']) || ['0', '0px'].includes(String(st['outline-width']))) || st.$paintUnmodeled) return null;
    }
    // A list marker sits on that line.
    if (style.$listItem && (String(style['list-style-type'] ?? 'disc') !== 'none' || !['none', undefined].includes(style['list-style-image']))) return null;
    return px(st.$strutGap);
  }
  // The ancestors whose overflow can clip or scroll a box: those from its nearest position: fixed ancestor (or itself)
  // down. A fixed box's containing block is the viewport (an ancestor that would contain it is Unknown before this), so
  // the overflow of the boxes around it neither clips nor scrolls it or its descendants (CSS Overflow 3 §3).
  function clipChain(parents: Ancestor[], style: Styles) {
    if (style?.$fixed) return [];
    const at = parents.findLastIndex((p: Ancestor) => p.style?.$fixed);
    return at < 0 ? parents : parents.slice(at);
  }
  // An absolutely positioned or fixed child of a grid or flex container, laid out against its containing block once the
  // container's size is known (finalAncestors: the ancestors with the container's final size). staticOrigin: where it
  // sits on an axis whose insets are both auto (its static position, page coordinates), when the container knows it.
  function solveOutOfFlow(item: StyledBox, r: Region, finalAncestors: Ancestor[], style: Styles, emit: boolean, staticOrigin: Axes | { inline: Expression; block: Expression; } | null | undefined | null | undefined) {
    // position: fixed: the viewport is the containing block, unless an ancestor transform (or a clip or
    // scroll that would move it relative to the page) intervenes, which is not modeled.
    if (item.style.$fixed) {
      // An ancestor transform makes that ancestor the containing block of fixed descendants (CSS Transforms 1
      // §2): the box is placed against it and scrolls with it instead of staying on the viewport.
      const trap = finalAncestors.findLast((ancestor: any) => ancestor.style && containsFixed(ancestor.style) && ancestor.box);
      // The trap is a likely bug (a toast or modal meant for the viewport, placed against a header or a
      // card): a warning besides the Unknown, so it is not only a not-checked line.
      if (trap && !layoutWarnings.some(w => w.code === 'W_LAYOUT_FIXED_TRAPPED' && w.path === item.box.path)) layoutWarnings.push({ code: 'W_LAYOUT_FIXED_TRAPPED', severity: 'warning', box: item.box.label, path: item.box.path, ancestor: trap.box.label,
        message: `${item.box.label} is position: fixed, but ${trap.box.label} (${fixedContainer(trap.style)}) becomes its containing block: it is placed against ${trap.box.label} and moves with it instead of staying on the viewport. Render it outside that box (a portal to the end of body), or drop the property`, ...ranges(r) });
      if (trap) throw Object.assign(new Error(`${item.box.label} is position: fixed, but its ancestor ${trap.box.label} has ${fixedContainer(trap.style)}, which makes it the containing block: ${item.box.label} is placed against ${trap.box.label} and scrolls with it, not with the viewport. Move it outside that box (for example to the end of body), or drop the property`), { code: 'U_LAYOUT_FIXED_CONTAINED', box: item.box, region: r, ancestor: trap.box.label, ancestorPath: trap.box.path, property: 'transform' });
      // An ancestor that hides, clips or scrolls its overflow is not its containing block: the box escapes it (CSS
      // Overflow 3 §3 clips only the boxes whose containing block chain passes through it; measured in Chromium and
      // WebKit: drawn and hit-tested outside). clip / clip-path on an ancestor and subgrid placement stay Unknown.
      if (finalAncestors.some((ancestor: any)=>ancestor.subgrid || (!ancestor.style && ancestor.clipped) || (ancestor.style && (String(ancestor.style.clip ?? 'auto') !== 'auto' || String(ancestor.style['clip-path'] ?? 'none') !== 'none')))) throw Object.assign(new Error(`${item.box.label} is position: fixed inside an ancestor with clip or clip-path, or subgrid placement`), { code: 'U_LAYOUT_CSS' });
      const viewport = { inline: width, block: height, origin: { inline: scalar(0), block: scalar(0) } };
      return solve(item.box,{inline:viewport.inline,block:viewport.block,containingBlock:{path:'viewport',...viewport},...(staticOrigin !== undefined ? { staticOrigin } : {})},r,finalAncestors,item.inherited ?? style,emit).map((result: any)=>result.region);
    }
    const containing = finalAncestors.findLast((ancestor: any)=>ancestor.positioned);
    // No positioned (or transformed) ancestor: the initial containing block — the viewport's size at the
    // top of the page — places it (CSS 2 §10.1), and it scrolls with the page. Usually a missing
    // position: relative on the box it was meant to sit in (a badge that jumps to the page corner).
    // A clipping or scrolling ancestor in between (does it clip the box?) stays Unknown.
    if (!containing && height && !finalAncestors.some((ancestor: any)=>ancestor.clipped || ancestor.subgrid || (ancestor.style && ['overflow-x','overflow-y'].some(key=>ancestor.style[key] !== 'visible')))) {
      const parent = finalAncestors.at(-1)?.box;
      if (emit && !layoutWarnings.some(w => w.code === 'W_LAYOUT_ABSOLUTE_PAGE' && w.path === item.box.path)) layoutWarnings.push({ code: 'W_LAYOUT_ABSOLUTE_PAGE', severity: 'warning', box: item.box.label, path: item.box.path, ...(parent ? { parent: parent.label } : {}),
        message: `${item.box.label} is position: absolute with no positioned ancestor, so it is placed against the page (the initial containing block), not ${parent ? parent.label : 'its parent'}. Give the box it belongs to position: relative`, ...ranges(r) });
      const initial = { inline: width, block: height, origin: { inline: scalar(0), block: scalar(0) } };
      return solve(item.box,{inline:initial.inline,block:initial.block,containingBlock:{path:'initial',...initial},...(staticOrigin !== undefined ? { staticOrigin } : {})},r,finalAncestors,item.inherited ?? style,emit).map((result: any)=>result.region);
    }
    // A containing block that hides its overflow (overflow: hidden, not scrolling) clips the box at its
    // padding box: the box is laid out as usual, and what reaches past that edge is cut off
    // (E_LAYOUT_ABSOLUTE_CLIPPED). Any other clipping ancestor stays Unknown.
    // A clipping or scrolling ancestor of the containing block clips the box as it clips the containing block's other
    // content (CSS Overflow 3 §3: the containing block chain passes through it), and the box is placed against the
    // containing block as in-flow content is: only those at or below the containing block are judged here.
    const containingAt = finalAncestors.indexOf(containing!);
    const clipping = finalAncestors.filter((ancestor: any, index: number) => ancestor.clipped && index >= containingAt);
    const ownClip = clipping.length === 1 && clipping[0] === finalAncestors.at(-1) && ['hidden', 'visible'].includes(clipping[0].style?.['overflow-x']) && ['hidden', 'visible'].includes(clipping[0].style?.['overflow-y']);
    // A scroll container that is the containing block: the box is placed against its padding box at
    // scroll offset 0 and scrolls with the content (what reaches past the end extends the scrollable
    // area instead of being cut off). Its size is known; its position, like the content's, only at
    // offset 0 (scroll-zero), so it has none otherwise.
    const ownScroll = clipping.length === 1 && clipping[0] === finalAncestors.at(-1) && containing === clipping[0] && [clipping[0].style?.['overflow-x'], clipping[0].style?.['overflow-y']].every(v => ['auto', 'scroll', 'hidden', 'visible'].includes(String(v))) && !ownClip;
    if (!containing?.paddingBlock || containing.subgrid || (clipping.length && !ownClip && !ownScroll)) throw new Error('Absolute boxes require an owned non-scrolling, unclipped containing block without subgrid placement');
    if (ownClip) containing.clips = { box: clipping[0].box.label, x: clipping[0].style['overflow-x'] === 'hidden', y: clipping[0].style['overflow-y'] === 'hidden' };
    return solve(item.box,{inline:containing.paddingInline!,block:containing.paddingBlock,...(staticOrigin !== undefined ? { staticOrigin } : {}),
      containingBlock:{path:containing.box.path,inline:containing.paddingInline!,block:containing.paddingBlock,origin:containing.paddingOrigin,...(containing.clips ? { clips: containing.clips } : {})}},r,finalAncestors,item.inherited ?? style,emit).map((result: Sized)=>result.region);

  }
  // Checklist I22: a block container whose only in-flow content is one inline-level box (inline-block, inline-flex or
  // inline-grid: a button in a div). The box is alone on one line: it starts at the content edge (text-align start or
  // left, ltr), or moves by text-align center, right or end (laid out as auto margins: see lineAligned), and is
  // shrink-to-fit wide (solve lays it out as its block-level display with width: fit-content). The
  // line is as tall as the box where the block's strut (its font's ascent and descent at its line-height) fits above
  // and below the box's baseline, the baseline of its text (or of the one block of text inside an inline-block). Measured in Chromium, Firefox and WebKit (840 combinations
  // of the block's font size and line-height, the text's font size, line-height and weight, and padding, for each of
  // inline-block, inline-flex and inline-grid shapes, in Roboto and in a Japanese font with a tall ascent): where the
  // strut fits with 0.5px to spare (unrounded font metrics) the block is the box's height in all three; within 0.2px
  // Firefox's can be 0.5px taller.
  // So a 1px margin is required, and 1px more where the strut's metrics are rounded apart from the text's (another
  // size). A box with no text, or overflow other than visible, has its baseline at its bottom edge, under which the
  // strut's descent hangs by amounts browsers round differently (38, 39 and 37.891px under a 34px box): Unknown.
  // Returns why the line is not modeled, or null where it is.
  const lineAligned = ['center', 'right', 'end'];
  const lineAscent = (lineHeight: number | undefined, ascent: number, descent: number) => div(add(q(String(lineHeight)), q(String(ascent - descent))), q(2));
  function loneInlineLevel(box: Box, style: Styles, kid: StyledBox, region: Region, ancestors: Ancestor[], detail: any = null) {
    const ks = kid.style, display = ks.$inlineDisplay;
    const reject = (why: string) => { throw Object.assign(new Error(why), { $lone: true }); };
    try {
      if (!['inline-block', 'inline-flex', 'inline-grid'].includes(display)) reject('its line layout is not modeled');
      // text-align center, right or end moves it by that share of the line's free space, and a box wider than the line
      // is start-aligned (CSS Text 3 §6.1; measured): what auto margins do to a fit-content block (intrinsicAuto), where
      // its horizontal margins are 0. With margins the line aligns its margin box and start-aligns it once the margin box
      // overflows, which auto margins do not: Unknown.
      const align = String(style['text-align']);
      if (style.direction !== 'ltr' || !['start', 'left', ...lineAligned].includes(align)) reject(`it is placed on its line by text-align: ${style['text-align']}${style.direction !== 'ltr' ? ` (${style.direction})` : ''}, which is not modeled`);
      if (lineAligned.includes(align) && ['margin-left', 'margin-right'].some(k => !['0', '0px'].includes(String(ks[k])))) reject(`with text-align: ${align} its horizontal margins (${ks['margin-left']}, ${ks['margin-right']}) move it on its line in a way that is not modeled`);
      if (!['normal', 'nowrap'].includes(String(style['white-space']))) reject(`white-space: ${style['white-space']} keeps the whitespace around it on the line, which is not modeled`);
      if (['margin-left', 'margin-right'].some(k => String(ks[k]) === 'auto')) reject('its auto inline margins are 0 on a line, which is not modeled');
      // container-type: inline-size or size contains its inline size: its shrink-to-fit width ignores its content
      // (CSS Containment 3 §3.1), which is not modeled.
      if (String(ks['container-type'] ?? 'normal') !== 'normal') reject(`container-type: ${ks['container-type']} contains its size, so its shrink-to-fit width ignores its content, which is not modeled`);
      if (!block) { if (detail) detail.top = null; return null; }
      const verticalAlign = String(ks['vertical-align'] ?? 'baseline');
      if (!detail && verticalAlign !== 'baseline') reject(`vertical-align: ${verticalAlign} is not modeled`);
      if (['margin-top', 'margin-bottom'].some(k => !['0', '0px'].includes(String(ks[k])))) reject('its vertical margins are part of its line, which is not modeled');
      const len = (st: any, k: string, label: string) => { const v = String(st[k] ?? '0'); if (v === '0') return zero; if (!/^\d+(?:\.\d+)?px$/.test(v)) reject(`${label}'s ${k} ${v} is not a px length`); return px(v); };
      const edge = (st: any, side: string, label: string) => add(len(st, `padding-${side}`, label), len(st, `border-${side}`, label));
      const autoHeight = (st: any) => String(st['block-size']) === 'auto' && ['auto', '0', '0px'].includes(String(st['min-block-size'])) && String(st['max-block-size']) === 'none';
      // A px height (border box) with no min or max height, or null for an auto one.
      const fixedHeight = (st: any, label: string) => {
        if (autoHeight(st)) return null;
        if (!/^\d+(?:\.\d+)?px$/.test(String(st['block-size'])) || !['auto', '0', '0px'].includes(String(st['min-block-size'])) || String(st['max-block-size']) !== 'none') reject(`${label}'s height (${st['block-size']}, min ${st['min-block-size']}, max ${st['max-block-size']}) is not modeled for its baseline`);
        const h = px(st['block-size']);
        return st['box-sizing'] === 'content-box' ? add(h, add(edge(st, 'top', label), edge(st, 'bottom', label))) : h;
      };
      const oneLine = (contract: any) => ['nowrap', 'one-line'].includes(contract?.wrap);
      // The text that sets the baseline, and from the box's border edges: top, to the top of that text's line box (at
      // least), and bottom, from the bottom of that line box (at least).
      let text, top, bottom;
      if (display === 'inline-grid') reject('the baseline of an inline-grid box is not modeled');
      if (display === 'inline-block') {
        // An inline-block's baseline is its last line's: its own text (the box is a text leaf), or the text of its only
        // child, a block in flow with no vertical margins (a div around a paragraph). Above that text's last line are its
        // earlier lines, so the room above is at least that of its first; below it, the edges of the child and the box.
        const single = !kid.box.text && (kid.box.children ?? []).length === 1 ? kid.box.children[0] : null;
        if (!(kid.box.text && !(kid.box.children ?? []).length) && !single) reject('its baseline is not the baseline of its own text (an inline-block with text and no child boxes, or with one block of text, is modeled)');
        if (ks['overflow-x'] !== 'visible' || ks['overflow-y'] !== 'visible') reject(`with overflow ${ks['overflow-x']} its baseline is its bottom margin edge, under which the strut hangs by amounts browsers round differently`);
        if (!['normal', 'start', 'flex-start', 'stretch'].includes(String(ks['align-content']))) reject(`align-content: ${ks['align-content']} moves its text`);
        const h = fixedHeight(ks, kid.box.label);
        if (single) {
          text = single;
          const list = styles(text, region, [...ancestors, { box: kid.box, style: ks, names: [] }], ks, false, true);
          if (new Set(list.map(x => JSON.stringify(x.style))).size !== 1) reject(`${text.label}'s styles change across the viewport range`);
          const ts = list[0].style;
          if (!text.text || (text.children ?? []).length || text.pseudo || !['block', 'flow-root'].includes(String(ts.display)) || !['static', 'relative'].includes(ts.position) || ts.float !== 'none') reject(`${text.label} is not a block of text in flow`);
          // A child that clips (hidden, clip) still gives the box its text's baseline (measured in Chromium, Firefox and
          // WebKit); one that scrolls (auto, scroll) may take a scrollbar's room: not modeled.
          if (['overflow-x', 'overflow-y'].some(k => !['visible', 'hidden', 'clip'].includes(String(ts[k])))) reject(`${text.label} has overflow ${ts['overflow-x']} ${ts['overflow-y']}, which is not modeled for the baseline`);
          if (['top', 'bottom'].some(side => !['0', '0px'].includes(String(ts[`margin-${side}`])))) reject(`${text.label} has vertical margins, which are not modeled for the baseline`);
          if (!autoHeight(ts)) reject(`${text.label} has its own height, which is not modeled for the baseline`);
          if (h) reject('in a box of fixed height the last line of its child is not modeled');
          top = add(edge(ks, 'top', kid.box.label), edge(ts, 'top', text.label));
          bottom = add(edge(ts, 'bottom', text.label), edge(ks, 'bottom', kid.box.label));
        } else {
          text = kid.box; top = edge(ks, 'top', kid.box.label);
          const L = q(String(text.contract?.font?.lineHeight ?? 0));
          if (h && !oneLine(text.contract)) reject('in a box of fixed height its last line is known only for text on one line');
          // A button centres its line in its content box (at the top where the line overflows it), which moves the
          // baseline down by that lead (measured in Chromium, Firefox and WebKit, e2e/layout-button-centre.spec.mjs).
          if (h && ks.$buttonCentre) { const lead = div(sub(sub(sub(h, top), edge(ks, 'bottom', kid.box.label)), L), q(2)); if (cmp(lead, zero) > 0) top = add(top, lead); }
          bottom = h ? sub(sub(h, top), L) : edge(ks, 'bottom', kid.box.label);
        }
      } else if (!kid.box.text && (kid.box.children ?? []).length === 1 && ['svg', 'img'].includes(kid.box.children[0].tag)) {
        // An inline-flex box whose only item is an svg or img has no text: its baseline is synthesized from that item's
        // bottom border edge (CSS Flexbox §8.5, CSS Align §9.1), and the strut comes from the font file through any text
        // measured in the parent's family (e2e/layout-inline-align.spec.mjs, lone-inline-level-replaced.test.mjs).
        if (detail) reject('its baseline is synthesized from an item without text: next to other boxes on its line that is not modeled');
        if (String(ks['flex-direction']) !== 'row' || String(ks['flex-wrap']) !== 'nowrap') reject(`flex-direction: ${ks['flex-direction']}, flex-wrap: ${ks['flex-wrap']} is not modeled for its baseline`);
        const item = kid.box.children[0];
        const list = styles(item, region, [...ancestors, { box: kid.box, style: ks, names: [] }], ks, false, true);
        if (new Set(list.map(x => JSON.stringify(x.style))).size !== 1) reject(`${item.label}'s styles change across the viewport range`);
        const ts = list[0].style;
        if (ts.display === 'none' || !['static', 'relative'].includes(ts.position) || ts.float !== 'none') reject(`${item.label} is not an item in flow`);
        if (['top', 'right', 'bottom', 'left'].some(side => !['0', '0px'].includes(String(ts[`margin-${side}`])))) reject(`${item.label} has margins, which are not modeled for the baseline`);
        const itemHeight = autoHeight(ts) ? null : fixedHeight(ts, item.label);
        if (!itemHeight) reject(`${item.label}'s height is not a px length, so where its bottom edge (the box's baseline) lies is not known`);
        const align = crossAlignment(ks['align-items'], ts['align-self']), cTop = edge(ks, 'top', kid.box.label), cBottom = edge(ks, 'bottom', kid.box.label);
        const h = fixedHeight(ks, kid.box.label) ?? add(add(cTop, itemHeight!), cBottom);
        // (An item of a definite height is not stretched: stretch places it at the start.)
        const offset = align === 'stretch' ? zero : mul(align, sub(sub(sub(h, cTop), cBottom), itemHeight!));
        const above = add(add(cTop, offset), itemHeight!), below = sub(h, above);
        let strut: any = null;
        const look = (b: Box) => { if (strut?.ascent !== undefined) return; for (const c of [b.contract, ...(b.contract?.textRuns ?? [])]) if (c?.textMetrics?.baseline && c.font && strut?.ascent === undefined) { const found = strutFromText(style, c, options.defaultFontSize); if (!found.reason) strut = found; else strut ??= found; } for (const child of b.children ?? []) look(child); };
        look(root);
        if (!strut || strut.reason) reject(`its line's strut (the font of ${box.label}) is not known: ${strut?.reason ?? 'no text in the document is measured with a font file'}`);
        const half = (L: number, A: number, D: number) => div(add(q(String(L)), q(String(A - D))), q(2));
        const strutAbove = half(strut.lineHeight, strut.ascent, strut.descent), strutBelow = sub(q(String(strut.lineHeight)), strutAbove);
        const spare = q(strut.exact ? 1 : 2), roomAbove = sub(above, strutAbove), roomBelow = sub(below, strutBelow);
        if (cmp(roomAbove, spare) < 0 || cmp(roomBelow, spare) < 0)
          reject(`the strut of ${box.label} (its font at line-height ${strut.lineHeight}px) reaches within ${number(spare)}px of ${kid.box.label}'s edges around its baseline, the bottom of ${item.label} (${number(roomAbove)}px to spare above, ${number(roomBelow)}px below): the line may be taller than the box, by amounts browsers round differently`);
        return null;
      } else {
        // An inline-flex box's baseline is its first item's (no item is baseline-aligned): one text item, in a row.
        if (kid.box.text || (kid.box.children ?? []).length !== 1) reject('its baseline is not that of one text item (an inline-flex box with one child box holding text is modeled)');
        if (String(ks['flex-direction']) !== 'row' || String(ks['flex-wrap']) !== 'nowrap') reject(`flex-direction: ${ks['flex-direction']}, flex-wrap: ${ks['flex-wrap']} is not modeled for its baseline`);
        text = kid.box.children[0];
        const list = styles(text, region, [...ancestors, { box: kid.box, style: ks, names: [] }], ks, false, true);
        if (new Set(list.map(x => JSON.stringify(x.style))).size !== 1) reject(`${text.label}'s styles change across the viewport range`);
        const ts = list[0].style;
        if (!text.text || (text.children ?? []).length || ts.display === 'none' || !['static', 'relative'].includes(ts.position) || ts.float !== 'none') reject(`${text.label} is not a text item in flow`);
        if (['top', 'right', 'bottom', 'left'].some(side => !['0', '0px'].includes(String(ts[`margin-${side}`])))) reject(`${text.label} has margins, which are not modeled for the baseline`);
        if (!autoHeight(ts)) reject(`${text.label} has its own height, which is not modeled for the baseline`);
        const align = crossAlignment(ks['align-items'], ts['align-self']), L = q(String(text.contract?.font?.lineHeight ?? 0));
        const h = fixedHeight(ks, kid.box.label), cTop = edge(ks, 'top', kid.box.label), tTop = edge(ts, 'top', text.label);
        if (!h) { top = add(cTop, tTop); bottom = add(edge(ts, 'bottom', text.label), edge(ks, 'bottom', kid.box.label)); }
        else {
          // In a px height the item is stretched or aligned in the content box (on one line: its height is known).
          let offset = zero;
          if (align !== 'stretch' && cmp(align, zero) !== 0) {
            if (!oneLine(text.contract)) reject(`${text.label} is aligned (align-items) in a box of fixed height: its height is known only for text on one line`);
            const cross = sub(sub(h, cTop), edge(ks, 'bottom', kid.box.label)), item = add(add(L, tTop), edge(ts, 'bottom', text.label));
            offset = mul(align, sub(cross, item));
          }
          top = add(add(cTop, offset), tTop); bottom = sub(sub(h, top), L);
        }
      }
      const metrics = text.contract?.textMetrics?.baseline, font = text.contract?.font;
      if (!metrics || !font) reject(`the baseline of ${text.label}'s text is not known (measure it with a font file)`);
      // (Its recorded ascent and descent hold only for the weights listed: a variable font whose metrics vary by
      // instance records its default instance.)
      if (metrics!.weights && ((font!.weight ?? 400) < metrics!.weights[0] || (font!.weight ?? 400) > metrics!.weights[1])) reject(`the recorded font metrics of ${text.label}'s text hold for weights ${metrics!.weights.join('–')}, not its ${font!.weight ?? 400}`);
      const strut = strutFromText(style, text.contract, options.defaultFontSize);
      const textAbove = lineAscent(font!.lineHeight, metrics!.ascent, metrics!.descent), textBelow = sub(q(String(font!.lineHeight)), textAbove);
      if (detail) {
        if (display === 'inline-block' && !oneLine(text.contract)) reject(`its baseline is its last line's, and ${text.label} may wrap: next to other boxes on its line that is not modeled (give its text a one-line contract)`);
        const edgeAlign = ['top', 'bottom'].includes(verticalAlign) ? verticalAlign : null;
        const length = /^(-?\d+(?:\.\d+)?)(px|%)$/.exec(verticalAlign);
        const lineHeight = String(ks['line-height']);
        const shift = edgeAlign || ['baseline', '0'].includes(verticalAlign) ? zero
          : length?.[2] === 'px' ? q(length[1])
          : length && /^\d+(?:\.\d+)?px$/.test(lineHeight) ? div(mul(q(length[1]), px(lineHeight)), q(100)) : null;
        if (shift === null || !Number.isInteger(number(shift)) || (edgeAlign && !oneLine(text.contract))) reject(`vertical-align: ${verticalAlign} is not modeled for this box`);
        const file = text.contract!.textMetrics!.font?.sha256;
        const fontIdentity = file ?? [font!.family, font!.weight ?? 400];
        const fontShape = JSON.stringify([fontIdentity, font!.size, font!.style ?? 'normal', metrics!.ascent, metrics!.descent, metrics!.unitsPerEm, metrics!.ascender, metrics!.descender]);
        // If both raw font metrics and the half-leading are whole pixels there is no per-engine rounding to cancel.
        const integral = metrics!.unitsPerEm !== undefined && [metrics!.ascender, metrics!.descender].every(v => Number.isInteger(v! * font!.size / metrics!.unitsPerEm!))
          && Number.isInteger((font!.lineHeight! - metrics!.ascent - metrics!.descent) / 2);
        Object.assign(detail, { top, bottom, textAbove, textBelow, fontShape, integral, edgeAlign, shift,
          oneLine: oneLine(text.contract), textMetrics: text.contract!.textMetrics, textWeight: font!.weight ?? 400, strut });
        return null;
      }
      if (strut.reason) reject(`its line's strut (the font of ${box.label}) is not known: ${strut.reason}`);
      const strutAbove = lineAscent(strut.lineHeight, strut.ascent, strut.descent), strutBelow = sub(q(String(strut.lineHeight)), strutAbove);
      const spare = q(strut.exact ? 1 : 2);
      // The strut in the text's own font (family, size, weight and line-height): both are rounded the same way, so with
      // no edge above or below the text the line is the box's height in all three browsers (measured: 126 sizes and
      // line-heights, an inline-block's own text, a block of text in it and an inline-flex item). Between 0 and the
      // spare the box's rounded baseline may move apart from the strut's: the spare holds there as elsewhere.
      const same = strut.exact && Math.abs(strut.lineHeight - font!.lineHeight!) < 1e-9 && strut.weight === (font!.weight ?? 400);
      const roomAbove = same ? top : sub(add(top, textAbove), strutAbove), roomBelow = same ? bottom : sub(add(bottom, textBelow), strutBelow);
      const fits = (room: Rational) => cmp(room, spare) >= 0 || (same && cmp(room, zero) === 0);
      if (!fits(roomAbove) || !fits(roomBelow))
        reject(`the strut of ${box.label} (its font at line-height ${strut.lineHeight}px) reaches within ${number(spare)}px of ${kid.box.label}'s edges around its baseline (${number(roomAbove)}px to spare above, ${number(roomBelow)}px below): the line may be taller than the box, by amounts browsers round differently`);
      return null;
    } catch (error: any) { if (error.$lone) return error.message; throw error; }
  }
  // #57 / #164 / #165: the horizontal layout of atomic inline boxes uses the flex line breaker with frozen
  // item sizes and collapsed inter-box spaces. The vertical layout is computed from the baselines on each line.
  const atomicInline = (st: any) => ['inline-block', 'inline-flex', 'inline-grid'].includes(String(st.$inlineDisplay)) && st.$inlineLevel && st.position === 'static' && st.float === 'none' && !st.$fixed;
  const noteInlineGap = (box: Box, items: StyledBox[], region: Region) => {
    if (layoutWarnings.some(w => w.code === 'W_LAYOUT_INLINE_GAP' && w.path === box.path)) return;
    const labels = items.map((c: StyledBox) => c.box.label);
    layoutWarnings.push({ code: 'W_LAYOUT_INLINE_GAP', severity: 'warning', box: box.label, path: box.path, items: labels,
      message: `${box.label} lays out ${labels.join(', ')} as inline-level boxes, with whitespace between them in the markup: each gap is a space of ${box.label}'s font (about a quarter of its font-size), not a value you set. Use display: flex with gap on ${box.label} instead`, ...ranges(region) });
  };
  function inlineRow(box: Box, style: Styles, region: Region, ancestors: Ancestor[]) {
    const kids = box.children ?? [];
    if (style.display !== 'block' || box.text || box.pseudo || (box.inline ?? []).length || kids.length < 2) return null;
    // (A details renders its summary and the rest in slots of their own, and a fieldset its legend apart: not a line.)
    if (['details', 'fieldset'].includes(box.tag)) return null;
    const fontless = ['0', '0px'].includes(String(style['font-size']));
    const spacing = ['word-spacing', 'letter-spacing'].map(key => String(style[key] ?? 'normal'));
    const normalSpacing = spacing.every(value => ['normal', '0', '0px'].includes(value));
    // Older box trees only say whitespace exists. Its positions are needed whenever it affects geometry.
    if (box.whitespace && box.spacesBefore === undefined && !(fontless && normalSpacing)) return null;
    const hasSpaces = Boolean(box.spacesBefore?.length) && !(fontless && normalSpacing);
    if (style['text-wrap-style'] !== 'auto' || (hasSpaces && (!block || fontless))) return null;
    if (!['normal', 'start', 'flex-start', 'stretch'].includes(String(style['align-content'] ?? 'normal'))) return null;
    // (A max-height or min-height clamps a flex container in a way that is not modeled: left to the block flow.)
    if (String(style['max-block-size'] ?? 'none') !== 'none' || !['auto', '0', '0px'].includes(String(style['min-block-size'] ?? 'auto'))) return null;
    const items = [];
    for (const kid of kids) {
      // (The first child decides cheaply whether to look further: most block containers hold block-level boxes.)
      const list = styles(kid, region, ancestors, style, false);
      if (!list.every(c => atomicInline(c.style)) || new Set(list.map(c => JSON.stringify(c.style))).size !== 1) return null;
      items.push({ box: kid, style: list[0].style });
    }
    if (hasSpaces) noteInlineGap(box, items, region);
    const unknown = (item: StyledBox, why: string) => Object.assign(new Error(`${item.box.label} is inline-level inside the block container ${box.label}, on one line with ${items.length - 1} other box${items.length > 2 ? 'es' : ''}: ${why}`), { code: 'U_LAYOUT_INLINE', box: item.box, region });
    const details = items.map(item => {
      const detail = {}, why = loneInlineLevel(box, style, item, region, ancestors, detail);
      if (why) throw unknown(item, why);
      return detail;
    });
    let spaces;
    if (hasSpaces) {
      const {textMetrics, textWeight, strut}: any = details.find((d: any) => !d.strut.reason && d.strut.weight === d.textWeight && d.textMetrics.baseline.spaceAdvance !== undefined) ?? details[0];
      const {spaceAdvance, unitsPerEm} = textMetrics?.baseline ?? {};
      if (spaceAdvance === undefined || strut.reason || strut.weight !== textWeight)
        throw unknown(items[0], 'the collapsed space needs the parent font file measured at its weight');
      const mismatch = fontFaceMismatch(fontFaces, {font: textMetrics.font, text: ' '});
      if (mismatch) throw unknown(items[0], mismatch);
      if (style['text-rendering'] === 'optimizelegibility' && textMetrics.font?.aat !== false)
        throw unknown(items[0], 'text-rendering may change how the space is shaped');
      const spacingPx = spacing.map(value => ['normal', '0', '0px'].includes(value) ? zero : /^-?\d+(?:\.\d+)?px$/.test(value) ? px(value) : null);
      if (spacingPx.includes(null)) throw unknown(items[0], 'word-spacing and letter-spacing must resolve to px');
      const size = spacingPx.reduce(add as any, div(mul(q(spaceAdvance), q(strut.size)), q(unitsPerEm)));
      if (cmp(size!, zero) < 0) throw unknown(items[0], 'negative collapsed space widths are not modeled');
      const indices = new Set(box.spacesBefore), count = [0];
      for (let i = 0; i < kids.length; i++) count.push(count[i] + Number(indices.has(i)));
      spaces = {indices, count, size};
    }
    const baselines = new Map(items.map((item, i) => [item.box.path, details[i]]));
    const strutSource = details.find((d: any) => d.strut?.exact) ?? details.find((d: any) => d.strut && !d.strut.reason);
    const wraps = String(style['white-space']) !== 'nowrap';
    const align = String(style['text-align']);
    return { ...style, display: 'flex', 'flex-direction': 'row', 'flex-wrap': wraps ? 'wrap' : 'nowrap', 'align-items': 'flex-start', 'align-content': 'flex-start', 'justify-content': align === 'center' ? 'center' : ['right', 'end'].includes(align) ? 'flex-end' : 'flex-start', 'column-gap': '0px', 'row-gap': '0px', $inlineRow: {baselines, strutSource}, ...(spaces ? { $inlineRowSpaces: spaces } : {}) };
  }

  function inlineRowOffsets(box: Box, items: any, {baselines, strutSource}: any, region: Region) {
    const reject = (item: any, why: string) => { throw Object.assign(new Error(`${item.label} is inline-level inside the block container ${box.label}: ${why}`), { code: 'U_LAYOUT_INLINE', box: item, region }); };
    const details = items.map((item: any) => baselines.get(item.path));
    const baseline = details.filter((d: any) => !d.edgeAlign);
    const first = baseline[0];
    if (!first) reject(items[0], 'no box on this line establishes the baseline needed to place boxes with vertical-align: top or bottom');
    const sameRounding = (d: any) => d.fontShape === first.fontShape && Number.isInteger(number(sub(d.textAbove, first.textAbove)));
    const different = details.findIndex((d: any) => !d.edgeAlign && !sameRounding(d) && !(first.integral && d.integral));
    if (different >= 0) reject(items[different], 'its baseline text is in another font or line-height whose metrics round differently across browsers');
    const maximumOf = (values: any) => values.reduce((a: Rational, b: Rational) => cmp(a, b) >= 0 ? a : b);
    const above = (d: any) => add(add(d.top, d.textAbove), d.shift);
    const below = (d: any) => sub(add(d.bottom, d.textBelow), d.shift);
    const ascent = maximumOf(baseline.map(above)), descent = maximumOf(baseline.map(below));
    // The strut belongs to the container and is the same even on a line with no box in the container's font.
    if (!strutSource) reject(items[0], `its line's strut (the font of ${box.label}) is not known: ${first.strut.reason}`);
    const {strut} = strutSource;
    const strutAbove = lineAscent(strut.lineHeight, strut.ascent, strut.descent);
    const strutBelow = sub(q(String(strut.lineHeight)), strutAbove);
    const spare = q(strut.exact && baseline.every(sameRounding) ? 1 : 2);
    const fits = (edge: Rational, reference: Rational, get: any) => cmp(sub(edge, reference), spare) >= 0 || baseline.some((d: any) =>
      strut.exact && d.fontShape === strutSource.fontShape && cmp(d.textAbove, strutAbove) === 0 && cmp(d.textBelow, strutBelow) === 0 && cmp(get(d), reference) === 0);
    if (!fits(ascent, strutAbove, above) || !fits(descent, strutBelow, below))
      reject(items[0], `the strut of ${box.label} may make the line taller by amounts browsers round differently`);
    const height = add(ascent, descent);
    return details.map((d: any, i: number) => {
      if (!d.edgeAlign) return sub(ascent, above(d));
      const size = add(add(d.top, d.textAbove), add(d.bottom, d.textBelow));
      // A top/bottom-aligned box may increase the line's height. Where it does, the baseline position is not unique.
      if (cmp(size, height) > 0 || (d.edgeAlign === 'bottom' && baseline.some((b: Strut) => !b.oneLine)))
        reject(items[i], `vertical-align: ${d.edgeAlign} needs a known line height established by its baseline-aligned boxes`);
      return d.edgeAlign === 'top' ? zero : sub(height, size);
    });
  }

  // A measurement (emit false) of the same box with the same space, region, inherited style and ancestors is solved once.
  // A box is measured again for every level above it that measures its child and then lays it out, so without this
  // the work grows with the depth of the tree (each box once per ancestor). The ancestors' heights and positions are
  // left out of the key: a container is measured before its own height and place are known and laid out after, and
  // its children's measurements are the same either way (checked over the unit tests' analyses: no measurement whose
  // key matched returned a different result). A measurement that records anything (a diagnostic, a warning, a fact,
  // a geometry row, a write to a Map or Set) is not kept, so every one of those still happens.
  const measured = new Map(), regionKeys = new WeakMap();
  const keyValue = (key: string, value: any) => value && typeof value === 'object' && typeof value.path === 'string' && 'tag' in value ? `\u0000box:${value.path}` : memoValue(key, value);
  const contentKey = (value: unknown) => JSON.stringify(value, keyValue);
  const measuredRegionKey = (region: Region) => { let key = regionKeys.get(region); if (key === undefined) regionKeys.set(region, key = regionKey(region)); return key; };
  const heightOrPlace = new Set(['block', 'paddingBlock', 'contentOrigin', 'paddingOrigin']);
  const ancestorKey = (ancestor: Ancestor) => contentKey(Object.entries(ancestor).filter(([key]) => !heightOrPlace.has(key)).map(([key, value]) => [key, key === 'style' ? inheritedId(value) : value]));
  const recorded = () => `${collectionWrites}|${diagnostics.length}|${findings.length}|${checks.length}|${policies.length}|${sizes.length}|${queries.length}|${queryFacts.length}|${subgrids.length}|${scrollbars.length}|${invalidSubstitutions.length}|${layoutWarnings.length}|${generatedTexts.length}|${transitionSizes.length}|${animated.length}|${geometry.length}|${waived.length}|${overhangs.length}|${inlineElements.length}|${attributeNotes.length}|${intrinsicReads}|${intrinsicDepends}|${sawTransform}`;
  function solve(box: Box, available: Available, region: Region, parents: Ancestor[] = [], inherited: {}, emit = true): Sized[] {
    if (emit) return solveOnce(box, available, region, parents, inherited, emit);
    const key = `${objectId(memoBox(box))}|${contentKey(available)}|${measuredRegionKey(region)}|${inheritedId(inherited)}|${parents.map(ancestorKey).join('/')}`;
    const kept = measured.get(key);
    if (kept) return kept;
    const before = recorded();
    const results = solveOnce(box, available, region, parents, inherited, emit);
    // (Frozen: every caller that measures this box gets these objects.)
    if (recorded() === before) measured.set(key, Object.freeze(results.map((result: Sized) => Object.freeze(result))));
    return results;
  }
  function solveOnce(box: Box, available: Available, region: Region, parents: Ancestor[] = [], inherited: any, emit = true): Sized[] {
    let results: Sized[] = [];
    const movedLater: Region[] = [];
    if (emit) box.$starts = { geometry: geometry.length, sizes: sizes.length };
    try {
      // A table with measured rowspan cells whose width varies: split the region where a cell's line count changes.
      const tableStates = (state: StyleState): StyleState[] => {
        if (box.tag !== 'table' || state.style.display !== 'table') return [state];
        return tableVisibility(box, state, parents).flatMap(region => tableParts({ ...state, region }));
      };
      const tableParts = (state: StyleState): StyleState[] => {
        const probe: any[] = [];
        try { tableAsGrid(box, state.style, state.region, parents, false, available, probe); } catch { return [state]; }
        let pieces = [state.region];
        for (const { inner, thresholds } of probe) for (const t of thresholds) pieces = pieces.flatMap(r => { const p = partition(r, diff(inner, scalar(t)), '>='); return [...p.yes, ...p.no]; });
        if (pieces.length > 256) throw new Error('Table region limit exceeded');
        return pieces.map(r => ({ ...state, region: r }));
      };
      const stateList = styles(box, region, parents, inherited, emit, !available.root).flatMap(tableStates);
      let styleSplits = 0;
      for (const state of stateList) {
        let { style } = state;
        // F55: a percentage top / bottom of a relative box refers to its containing block's height; in a block-flow parent
        // of auto height that is not definite, so it is auto: the box does not move (measured in Chromium, Firefox and
        // WebKit; a grid area resolves it, differently in WebKit, so only block flow).
        // The parent's auto height is indefinite only where the parent is itself in block flow (a stretched grid or flex
        // item has a definite height, against which Chromium and Firefox resolve the percentage: measured).
        const grand = parents.at(-2), parentInBlockFlow = !!grand && (grand.style?.$blockFlow || (grand.style?.display === 'block' && !grand.box?.text)) && !['absolute', 'fixed'].includes(String(parents.at(-1)?.style?.position)) && !parents.at(-1)?.style?.$fixed;
        if (inherited?.$blockFlow && parentInBlockFlow && !available.root && style.position === 'relative' && String(inherited['block-size'] ?? 'auto') === 'auto') {
          const pct = ['top', 'bottom'].filter(key => /%$/.test(String(style[key] ?? '')));
          if (pct.length) {
            if (emit && !box.pseudo && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === box.path && w.properties.includes(pct[0])))
              layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: box.label, path: box.path, properties: pct, css: pct.filter(key => style.$sources?.[key]).map(key => ({ property: key, file: style.$sources[key].file, line: style.$sources[key].line, selector: style.$sources[key].selector })),
                message: `${box.label}: ${pct.map(key => `${key}: ${style[key]}`).join(', ')} does nothing: a percentage ${pct.length === 1 ? pct[0] : 'top / bottom'} refers to the containing block's height, and its parent has no height (auto), so it is treated as auto. Give the parent a height, or use transform: translateY(${style[pct[0]]}) (a percentage of the box itself)` });
            style = { ...style, ...Object.fromEntries(pct.map(key => [key, 'auto'])) };
          }
        }
        // F56: a percentage height (or min / max height) refers to the containing block's height; in a block-flow parent
        // of auto height that is itself in block flow it is not definite, so height is auto, min-height 0, max-height none
        // (CSS 2.2 §10.5; measured in Chromium, Firefox and WebKit — under a grid the parent's height is definite).
        // The document root (html) in block flow with an auto height is as tall as its content as well, so body's
        // percentage is not definite either (checklist I45; measured in the three browsers in standards mode — in quirks
        // mode body fills the viewport instead, which checkDoctype reports).
        const rootParent = parents.length === 1 && Boolean(parents[0].box?.documentRoot);
        if (inherited?.$blockFlow && (parentInBlockFlow || rootParent) && !available.root && !['absolute', 'fixed'].includes(style.position) && !style.$fixed && String(inherited['block-size'] ?? 'auto') === 'auto') {
          const idle: Record<string, any> = { 'block-size': 'auto', 'min-block-size': 'auto', 'max-block-size': 'none' };
          const pct = Object.keys(idle).filter(key => /%$/.test(String(style[key] ?? '')));
          if (pct.length) {
            const names: Record<string, any> = { 'block-size': 'height', 'min-block-size': 'min-height', 'max-block-size': 'max-height' };
            if (emit && !box.pseudo && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === box.path && w.properties.includes(pct[0])))
              layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: box.label, path: box.path, properties: pct, css: pct.filter(key => style.$sources?.[key]).map(key => ({ property: key, file: style.$sources[key].file, line: style.$sources[key].line, selector: style.$sources[key].selector })),
                message: `${box.label}: ${pct.map(key => `${names[key]}: ${style[key]}`).join(', ')} does nothing: a percentage height refers to the parent's height, and ${parents.at(-1)?.box?.label ?? 'its parent'} has none (auto), so it is ignored. Give the parent a height, or make it a flex or grid container and stretch this box` });
            style = { ...style, ...Object.fromEntries(pct.map(key => [key, idle[key]])) };
          }
        }
        // F53: an in-flow child of a block-flow parent has auto margin-top / margin-bottom of 0 (see the collect step).
        if (inherited?.$blockFlow && !available.root && !['absolute', 'fixed'].includes(style.position) && !style.$fixed && ['margin-top', 'margin-bottom'].some(key => String(style[key]) === 'auto'))
          style = { ...style, ...Object.fromEntries(['margin-top', 'margin-bottom'].filter(key => String(style[key]) === 'auto').map(key => [key, '0'])) };
        // A grid container whose only content is text (a chat bubble: display: grid on the p) has one anonymous grid
        // item holding it. With one minmax(0, 1fr) column, no row tracks and no item or content alignment, that item
        // fills the content box and its row is the text's height: the same as a block text leaf, which it is laid out as.
        const norm = (v: string) => String(v ?? '').replace(/\s+/g, '');
        if (style.display === 'grid' && !style.$blockFlow && box.text && !box.children.length && !box.pseudo && norm(style['grid-template-columns']) === 'minmax(0,1fr)'
          && style['grid-template-rows'] === 'none' && ['auto'].includes(String(style['grid-auto-rows'])) && style['grid-template-areas'] === 'none'
          && ['normal', 'stretch'].includes(String(style['align-items'])) && ['normal', 'stretch', 'legacy'].includes(String(style['justify-items'] ?? 'normal'))
          && ['normal', 'start', 'stretch'].includes(String(style['align-content'])) && ['normal', 'start', 'stretch'].includes(String(style['justify-content'])))
          style = { ...style, display: 'block', 'grid-template-columns': 'none', 'align-content': 'normal', 'justify-content': 'normal', $anonymousGridText: true } as any;
        // A block container whose only child is one inline phrasing element with text (<p><a>Read more</a></p>,
        // <li><a>Item</a></li>) is a text leaf with that element as its inline content: it takes the element's
        // text contract. In a grid or flex container the element would be an item instead (not folded).
        // (Not a details: what it renders depends on its open state and its summary, checked where its children are laid out.)
        if (style.display === 'block' && !box.text && !box.inline?.length && box.children.length && !box.pseudo && box.tag !== 'details') {
          const kids = box.children, textual = (k: Box) => k.text || k.inline?.length || (k.children ?? []).some(textual);
          // Only elements that stay display: inline and in flow are folded (nav > a { display: block } is a block-level
          // child; an absolutely positioned badge in a button is out of flow).
          const staysInline = (k: Box) => { try { return styles(k, state.region, [...parents.map((p) => ({ ...p, names: [] })), { box, style, names: [] }], style, false, false).every(s => s.style.display === 'inline' && s.style.position === 'static' && s.style.float === 'none'); } catch { return true; } };
          // (nested phrasing too: <a><strong>vrt</strong></a>, each element inline and in flow under its own parent, as in a
          // text leaf's own inline content)
          const chain = [...parents.map((p) => ({ ...p, names: [] })), { box, style, names: [] }];
          // (A child is checked in the region where its parent has that style: with the whole region each time, a
          // breakpoint that splits every level doubled the style calls per level.)
          const inlineTree = (k: Box, region: Region, above: Ancestor[], parentStyle: Styles | null | undefined): boolean => {
            if (!phrasingTags.has(k.tag) || k.tag === 'img') return false;
            let list; try { list = styles(k, region, above, parentStyle, false, false); } catch { return false; }
            if (!list.every(s => s.style.display === 'inline' && s.style.position === 'static' && s.style.float === 'none')) return false;
            return list.every(s => (k.children ?? []).every(c => inlineTree(c, s.region, [...above, { box: k, style: s.style, names: [] }], s.style)));
          };
          const allInline = kids.every(k => !(k.children ?? []).length ? phrasingTags.has(k.tag) && k.tag !== 'img' && staysInline(k) : inlineTree(k, state.region, chain, style));
          // One element: it brings its text contract. Several: the container's own contract sizes the line(s).
          if (allInline && kids.length === 1 && textual(kids[0]) && kids[0].contract && !box.contract)
            box = { ...box, text: true, inline: kids, children: [], contract: kids[0].contract, $foldedInline: true };
          // (One element of its own with no contract, nesting others: <p><a>Read the <span>guide</span></a></p>, the same.)
          else if (allInline && (kids.length > 1 || !kids[0].contract) && kids.some(textual) && box.contract) {
            // (One element's declared text bounds, max-length and the like, are the whole text's.)
            box = { ...box, text: true, inline: kids, children: [], $foldedInline: true, ...(kids.length === 1 && kids[0].authored && !box.authored ? { authored: kids[0].authored } : {}) };
            // reportTextFonts saw the box before it was folded (a box of children, not a text): it is a text with inline
            // elements, reported as such (a caller that measured its children's texts did not measure this one).
            if (options.reportTextFonts && !box.pseudo && !box.anonymous) textFonts.set(box.path, { varied: true, inline: true, classes: box.classes });
          }
        }
        // A percentage height against a parent whose height depends on its content (block flow in block flow, auto
        // height) computes to auto (CSS 2.2 §10.5; measured: height: 100% changes nothing there).
        {
          const parent = parents.at(-1), grand = parents.at(-2);
          const blockish = (st: any) => st && ['block', 'list-item'].includes(String(st.display)) && !st.$blockFlowGrid;
          // (Also in a grid item, or the item of a row flex container, that is aligned rather than stretched: its auto
          // height depends on its content too — measured in Chromium, Firefox and WebKit, checklist D2.)
          const alignedItem = grand && !grand.style.$blockFlow && String(parent?.style['block-size']) === 'auto' && (['grid', 'inline-grid'].includes(String(grand.style.display)) || (['flex', 'inline-flex'].includes(String(grand.style.display)) && !String(grand.style['flex-direction']).startsWith('column')))
            && crossAlignment(grand.style['align-items'], parent!.style['align-self']) !== 'stretch';
          if (/^\d+(?:\.\d+)?%$/.test(String(style['block-size'])) && style.position === 'static' && parent && grand && blockish(parent.style) && (blockish(grand.style) || alignedItem) && String(parent.style['block-size']) === 'auto' && !['html', 'body'].includes(parent.box.tag) && !available.percentBlock && !box.pseudo) {
            if (!layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === box.path && w.properties.includes('block-size')))
              layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: box.label, path: box.path, properties: ['block-size'], ...(style.$sources?.['block-size'] ? { css: [{ property: 'block-size', file: style.$sources['block-size'].file, line: style.$sources['block-size'].line, selector: style.$sources['block-size'].selector }] } : {}),
                message: `${box.label}: block-size: ${style['block-size']} has no effect (its parent ${parent.box.label} has an auto height, which depends on its content, so a percentage height computes to auto). Give ${parent.box.label} a height, or make it a grid or flex container that stretches ${box.label}`, ...ranges(state.region) });
            style = { ...style, 'block-size': 'auto' };
          }
        }
        const inertMain = available.flexItem && style.position !== 'absolute' ? inertMainSize(style, box, available.flexItem.main) : null;
        if (inertMain) style = { ...style, [inertMain]: 'auto', $inertMain: { property: inertMain, value: style[inertMain] } } as any;
        // A flex item's main size is the one its container resolved (grown, shrunk or clamped by its min/max, §9.7) and
        // passes down as the available size; its own width or height is only the base (measured: width: 50px with
        // flex-grow: 2 is 240px wide in a 300px row).
        else if (available.flexItem && style.position !== 'absolute') {
          const size = available.flexItem.main === 'block' ? 'block-size' : 'inline-size';
          const given = available[available.flexItem.main];
          // Unchanged (the item neither grew nor shrank, nor was clamped): keep its own size, which other rules read.
          const sides = available.flexItem.main === 'block' ? ['top', 'bottom'] : ['left', 'right'];
          const own = /^\d+(?:\.\d+)?px$/.test(String(style[size])) ? add(px(style[size]), style['box-sizing'] === 'content-box' ? sides.map(side => add(px(style[`padding-${side}`]), px(style[`border-${side}`]))).reduce(add, zero) : zero) : null;
          const same = own && given && cmp(given.x, zero) === 0 && cmp(given.y, zero) === 0 && cmp(evaluate(given, { x: zero, y: zero }), own) === 0;
          if (style[size] !== 'auto' && given && !same) style = { ...style, [size]: 'auto', $flexMain: style[size] };
        }
        // A column item's shrink-to-fit width, resolved by its container (fitColumnItems).
        if (available.$fitContent && style.position !== 'absolute') style = { ...style, ...available.$fitContent };
        if (box.tag === 'html' && !parents.length) { rootFontSize = rootSize(style); unitContext.rootFontSize = rootFontSize; setRootFontSize(rootFontSize); }
        // The root's own scroll-padding / scroll-margin in rem: WebKit resolves them against the initial font size, the
        // others against the root's (measured, e2e/layout-scroll-lengths.spec.mjs: 3.75rem on a 10px root is 60px in
        // WebKit, 37.5px in Chromium and Firefox). Folded only where the two agree: a root at the default font size.
        if (box.tag === 'html' && !parents.length) style = foldScrollLengths({ ...style }, rootFontSize && options.defaultFontSize && cmp(rootFontSize, q(String(options.defaultFontSize))) === 0 ? rootFontSize : null);
        // A fixed table is laid out as its equivalent grid (rows and sections as contents, cells as blocks).
        if (box.tag === 'table' && style.display === 'table') style = tableAsGrid(box, style, state.region, parents, emit, available);
        if (!['grid', 'flex'].includes(style.display) && style.display !== 'none') { const generatedText = generatedElsewhere(box, state.region, [...parents, { box, style }], style); if (generatedText) box.generated = generatedText; if (generatedText && ownAutospace.has(generatedText)) autospaceTextCheck(box, style.$lang); }
        // A cell's width seeds its column (the cell fills the column); its height stretches to the row.
        style = tablePlacement(box, style);
        // A grid with no explicit columns (none, and no grid-template-areas) flowing by rows: its items share one
        // implicit column sized by grid-auto-columns (Grid §7.6). At its initial auto that is laid out as the explicit
        // column `auto` (an item placed past column 1, which would add columns, stays Unknown in frAutoMinimums).
        if (['grid', 'inline-grid'].includes(style.display) && !style.$blockFlow && style['grid-template-columns'] === 'none' && style['grid-template-areas'] === 'none'
          && String(style['grid-auto-columns'] ?? 'auto') === 'auto' && style['grid-auto-flow'] === 'row')
          style = { ...style, 'grid-template-columns': 'auto', $implicitColumn: true } as any;
        // Where the column's minimum is not known the grid keeps no columns, and the reason is thrown where its items
        // are laid out (after the checks of the box itself, such as E_LAYOUT_FLOAT).
        // (A grid that is a query container: once its content width is known, below, as its items' styles may ask for it.)
        const columnsOfContainer = ['inline-size', 'size'].includes(String(style['container-type'])) && ['grid', 'inline-grid'].includes(style.display) && !style.$blockFlow
          ? { 'grid-template-columns': style['grid-template-columns'], $implicitColumn: style.$implicitColumn } : null;
        if (columnsOfContainer) implicitColumnUnknowns.delete(box);
        else {
          // An item whose styles change inside this state's region (a media query on its padding): the columns are
          // sized again in each part where its styles hold, as separate states (a table, whose conversion reports
          // findings, is not split).
          try { style = frAutoMinimums(box, style, state.region, parents); if (style.$implicitColumn) implicitColumnUnknowns.delete(box); }
          catch (error: any) {
            if (error.styleParts?.length > 1 && box.tag !== 'table' && ++styleSplits <= 64) {
              for (const part of error.styleParts) stateList.push({ ...state, region: part });
              continue;
            }
            if (!style.$implicitColumn) throw error;
            implicitColumnUnknowns.set(box, error); style = { ...style, 'grid-template-columns': 'none', $implicitColumn: false } as any;
          }
        }
        // min-block-size on a grid or flex container (auto height, not stretched by its parent): Grid §12.7.1 and
        // Flexbox §9.4 size the tracks or the line again against the container at its minimum, so where the natural
        // height falls short it lays out as if its height were the minimum (rows, fr rows and the flex line stretch).
        if (block && ['grid', 'inline-grid', 'flex', 'inline-flex'].includes(style.display) && !['auto', '0', '0px'].includes(String(style['min-block-size'])) && style['block-size'] === 'auto'
          // (Also an aligned item of a flex row: its cross size is its content raised to the minimum, like a grid item's.)
          && !available.$minNatural && !available.$minRaised && !available.root && !(available.flexItem && !(available.flexItem.main === 'inline' && available.alignBlock !== undefined)) && !available.flexBlockMinimum && !(available.block && available.alignBlock === undefined)) {
          const edge = (key: any) => style[key] === 'ua' ? scalar(0) : spacing(style[key]);
          const edges = ['padding-top', 'padding-bottom', 'border-top', 'border-bottom'].map(edge).reduce(sum, scalar(0));
          for (const natural of solve(box, { ...available, $minNatural: true }, state.region, parents, inherited, false)) {
            if (!natural.block) throw new Error('CSS min-block-size on a container whose height is not known is not modeled');
            for (const m of lengthPieces(style['min-block-size'], available.percentBlock ?? available.block, natural.region, style)) {
              const minimum: any = style['box-sizing'] === 'content-box' ? sum(m.value, edges) : m.value;
              const split = partition(m.region, diff(natural.block, minimum), '>=');
              for (const r of split.yes) results.push(...solve(box, { ...available, $minNatural: true }, r, parents, inherited, emit));
              // (An aligned item keeps its area's size as block, for its offset; its own height is the raised one.)
              for (const r of split.no) results.push(...solve(box, available.alignBlock !== undefined ? { ...available, $raisedBlock: minimum, $minRaised: true } : { ...available, block: minimum, $minRaised: true }, r, parents, inherited, emit));
            }
          }
          continue;
        }
        // An absolute box with an auto height is its content's, raised to its min-height and capped by its max-height
        // (the minimum wins): its content is laid out once at its natural height, and where that falls outside the
        // bounds the box is laid out again at the bound.
        const boundOf = (key: string) => !['auto', 'none', '0', '0px', undefined].includes(style[key] === undefined ? undefined : String(style[key]));
        if (block && style.position === 'absolute' && style['block-size'] === 'auto' && !available.$minNatural && !available.$minRaised && (boundOf('min-block-size') || boundOf('max-block-size'))) {
          const edge = (key: any) => style[key] === 'ua' ? scalar(0) : spacing(style[key]);
          const edges = ['padding-top', 'padding-bottom', 'border-top', 'border-bottom'].map(edge).reduce(sum, scalar(0));
          const outer = (value: Expression) => style['box-sizing'] === 'content-box' ? sum(value, edges) : value;
          const basis = available.percentBlock ?? available.containingBlock?.block ?? available.block;
          for (const natural of solve(box, { ...available, $minNatural: true }, state.region, parents, inherited, false)) {
            if (!natural.block) throw new Error('An absolute box with an auto height and a min or max height, whose content height is not known, is not modeled');
            let parts = [{ region: natural.region, size: null }];
            if (boundOf('max-block-size')) parts = parts.flatMap((part) => lengthPieces(style['max-block-size'], basis, part.region, style).flatMap((m: any) => {
              const split = partition(m.region, diff(outer(m.value), natural.block!), '>=');
              return [...split.yes.map(r => ({ region: r, size: null })), ...split.no.map(r => ({ region: r, size: outer(m.value) }))];
            }));
            if (boundOf('min-block-size')) parts = parts.flatMap((part) => lengthPieces(style['min-block-size'], basis, part.region, style).flatMap((m: any) => {
              const split = partition(m.region, diff((part.size ?? natural.block)!, outer(m.value)), '>=');
              return [...split.yes.map(r => ({ region: r, size: part.size })), ...split.no.map(r => ({ region: r, size: outer(m.value) }))];
            }));
            // part.size already has both bounds applied (the minimum wins): it is not capped again by max-block-size.
            for (const part of parts) results.push(...solve(box, part.size ? { ...available, $raisedBlock: part.size, $minRaised: true, $minNatural: true, $boundedBlock: true } : { ...available, $minNatural: true }, part.region, parents, inherited, emit));
          }
          continue;
        }
        // Shrink-to-fit (CSS 2 §10.3.7): an absolute or fixed box with one inline inset and an auto width is its
        // max-content width (clamped by its max- and min-width) where that fits the room the inset leaves; where it may
        // not, Unknown. (Measured in Chromium, Firefox and WebKit.) width: fit-content with one inset is that same width
        // (CSS Sizing 3 §3.2: against the room the inset leaves); with both it is Unknown (see sized above).
        if (style.position === 'absolute' && ['auto', 'fit-content'].includes(String(style['inline-size'])) && available.containingBlock && !box.pseudo
          && ['left', 'right'].filter(side => style[side] !== undefined && style[side] !== 'auto').length === 1) {
          const sizes = frAutoMinimums(box, style, state.region, parents, true, 'shrink-to-fit');
          const set = ['left', 'right'].find(side => style[side] !== undefined && style[side] !== 'auto');
          const edges = ['left', 'right'].flatMap(side => [style[`padding-${side}`], style[`border-${side}`]]).map(v => v === 'ua' || v === undefined || v === '0' ? zero : px(v)).reduce(add, zero);
          // The content measurement's max-content width is not capped by the box's own max-width (a flex base size
          // ignores it): the max-width caps the shrink-to-fit width here (px only; other values stay Unknown).
          let maxContent = sizes.max;
          const capText = String(style['max-inline-size'] ?? 'none');
          if (capText !== 'none') {
            if (!/^\d+(?:\.\d+)?px$/.test(capText)) throw Object.assign(new Error(`${box.label}: a shrink-to-fit width capped by max-width ${capText} is not modeled`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
            let cap = style['box-sizing'] === 'content-box' ? add(px(capText), edges) : px(capText);
            if (cmp(cap, edges) < 0) cap = edges;
            if (cmp(maxContent, cap) > 0) maxContent = cap;
          }
          const room = diff(available.containingBlock.inline, insetLength(style[set!], available.containingBlock.inline));
          if (clip(state.region, diff(scalar(maxContent!), room), true)) throw Object.assign(new Error(`${box.label}: its shrink-to-fit width (max-content ${number(maxContent)}px) may not fit the room its inset leaves; that is not modeled`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
          let used = maxContent;
          if (!['auto', '0', '0px'].includes(String(style['min-inline-size']))) { const m = px(style['min-inline-size']); const outer = style['box-sizing'] === 'content-box' ? add(m, edges) : m; if (cmp(outer, used) > 0) used = outer; }
          // The used width is a border-box width; box-sizing stays as declared (it also sizes the block axis), so a
          // content-box box gets the width less its inline padding and borders.
          const declared = style['box-sizing'] === 'content-box' ? sub(used, edges) : used;
          // (Its exact decimal text, which may hold more digits than a double: null when it has no finite one.)
          const text = decimal(declared);
          if (text === null) throw Object.assign(new Error(`${box.label}: its shrink-to-fit width ${exact(used)}px is not a finite decimal`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
          style = { ...style, 'inline-size': `${text}px`, 'min-inline-size': 'auto', 'max-inline-size': 'none', $shrinkToFit: true } as any;
        }
        // An intrinsic width keyword on a block in block flow (CSS Sizing 3 §3.2): max-content and min-content are that
        // width; fit-content is min(max-content, max(min-content, available)), which is an auto width clamped to
        // [min-content, max-content]. With its own min- or max-width the clamps would
        // nest the other way round, so that stays Unknown; so does an inline-size container, whose intrinsic widths ignore
        // its content (CSS Containment 3 §3.1). (Measured in Chromium, Firefox and WebKit.)
        // An inline-level box alone on its line (its parent admitted it, checklist I22) is laid out as its block-level
        // display, shrink-to-fit: an auto width is fit-content.
        if (style.$inlineLevel && available.blockFlowChild && !box.pseudo && String(style['inline-size']) === 'auto') {
          if (String(style['container-type'] ?? 'normal') !== 'normal') throw Object.assign(new Error(`${box.label}: the shrink-to-fit width of an inline-level box with container-type: ${style['container-type']} (size containment) is not modeled`), { code: 'U_LAYOUT_GEOMETRY', box });
          if (!['auto', '0', '0px'].includes(String(style['min-inline-size'])) || String(style['max-inline-size'] ?? 'none') !== 'none') throw Object.assign(new Error(`${box.label}: the shrink-to-fit width of an inline-level box with its own min-width or max-width is not modeled`), { code: 'U_LAYOUT_GEOMETRY', box });
          style = { ...style, 'inline-size': 'fit-content' };
        }
        // A button (and input type=button/submit/reset) with an auto width is shrink-to-fit in block flow, whatever its
        // display (block, flow-root, list-item, table, flex, grid): it does not fill the line (HTML rendering, "button
        // layout"; measured in Chromium, Firefox and WebKit, e2e layout-button-centre). A block one is laid out as width:
        // fit-content (its px min- and max-width apply below); the other displays stay Unknown. (A grid item or a flex
        // item is stretched or sized as any other; between two insets when absolute it is Unknown, in styles.)
        if (buttonLikeBox(box) && !box.pseudo && String(style['inline-size']) === 'auto' && !style.$inlineLevel && available.blockFlowChild && ['static', 'relative'].includes(style.position)) {
          if (style.display !== 'block') throw Object.assign(new Error(`${box.label}: a button with display: ${style.display} and an auto width in block flow is shrink-to-fit, which is not modeled for that display; give it a width`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
          style = { ...style, 'inline-size': 'fit-content' };
        }
        // Its own px min-width and max-width apply to the keyword's width as to any width: max-width first, then
        // min-width (min wins). fit-content, min(max-content, max(min-content, available)), capped by M is
        // min(H, max(min-content, available)) with H = min(max-content, M): an auto width clamped to
        // [min(min-content, H), H]; a min-width m raises both ends to at least m. (Measured in Chromium, Firefox and
        // WebKit, content-box too.) A bound in another unit stays Unknown.
        const intrinsicKeyword = String(style['inline-size']);
        const pxBound = (key: string) => { const v = String(style[key] ?? 'none'); return ['auto', 'none', '0', '0px'].includes(v) || /^\d+(?:\.\d+)?px$/.test(v); };
        if (['fit-content', 'min-content', 'max-content'].includes(intrinsicKeyword) && !box.pseudo && (style.display === 'block' || style.$inlineLevel) && ['static', 'relative'].includes(style.position)
          && ['block', 'flow-root'].includes(String(parents.at(-1)?.style.display)) && pxBound('min-inline-size') && pxBound('max-inline-size')
          && !['inline-size', 'size'].includes(String(style['container-type']))) {
          const sizes = frAutoMinimums(box, style, state.region, parents, true, 'shrink-to-fit');
          const edges = ['left', 'right'].flatMap(side => [style[`padding-${side}`], style[`border-${side}`]]).map(v => v === 'ua' || v === undefined || v === '0' ? zero : px(v)).reduce(add, zero);
          // (Border-box widths; a content-box box declares them less its inline padding and borders.)
          const declare = (value: Rational) => {
            const text = decimal(style['box-sizing'] === 'content-box' ? sub(value, edges) : value);
            if (text === null) throw Object.assign(new Error(`${box.label}: its ${intrinsicKeyword} width ${exact(value)}px is not a finite decimal`), { code: 'U_LAYOUT_GEOMETRY', box: box.label, path: box.path });
            return `${text}px`;
          };
          // A px bound as a border-box width (never below the padding and border), or null.
          const bound = (key: string) => {
            const v = String(style[key] ?? 'none');
            if (['auto', 'none'].includes(v)) return null;
            const b = ['0', '0px'].includes(v) ? zero : px(v), outer = style['box-sizing'] === 'content-box' ? add(b, edges) : b;
            return cmp(outer, edges) < 0 ? edges : outer;
          };
          const atMost = bound('max-inline-size'), atLeast = bound('min-inline-size');
          const lower = (a: Rational, b: Rational) => cmp(a, b) < 0 ? a : b, upper = (a: Rational, b: Rational) => cmp(a, b) > 0 ? a : b;
          const clampBounds = (v: Rational) => { let w = atMost ? lower(v, atMost) : v; if (atLeast) w = upper(w, atLeast); return w; };
          const max = upper(sizes.max, sizes.min);
          if (intrinsicKeyword === 'fit-content') {
            const high = atMost ? lower(max, atMost) : max;
            let low = lower(sizes.min, high), top = high;
            if (atLeast) { low = upper(low, atLeast); top = upper(top, atLeast); }
            style = { ...style, 'inline-size': 'auto', 'min-inline-size': declare(low), 'max-inline-size': declare(top) };
          } else style = { ...style, 'inline-size': declare(clampBounds(intrinsicKeyword === 'min-content' ? sizes.min : max)), 'min-inline-size': 'auto', 'max-inline-size': 'none' };
        }
        if (!validate(style, box, state.region, emit, available, parents.at(-1)?.style ?? null, parents)) continue;
        // A fieldset's first legend is rendered in its block-start border (HTML §15.3.13): it is not a
        // layout child, and the fieldset's effective border-top is max(border-top, legend height).
        const rendered = renderedLegend(box, style, state.region, parents);
        if (rendered) style = { ...style, 'border-top': `${lengthText(rendered.effectiveTop)}px` };
        if (box.tag==='body' && parents.at(-1)?.box.documentRoot && inherited['overflow-x']==='visible' && inherited['overflow-y']==='visible' && inherited['container-type']==='normal' && style['container-type']==='normal' && (style['overflow-x']!=='visible' || style['overflow-y']!=='visible')) throw Object.assign(new Error('Body overflow propagation requires explicit overflow on html; set html overflow to auto or hidden'),{code:'U_LAYOUT_SCROLLBAR'});
        const incoming=available, outerState=state;
        for (const {frame, region: frameRegion, record} of viewportFrames(box, style, incoming, outerState.region, emit)) {
        // (The root's scrollbar frame may hold only where it is shown: its region.)
        const state = frameRegion ? {...outerState, region: frameRegion} : outerState;
        const active=frame.inlineSize>0 || frame.blockSize>0;
        if (box.documentRoot && incoming.root) pageExtents.length = 0;
        if (active && (style['grid-template-columns']==='subgrid' || style['grid-template-rows']==='subgrid')) throw Object.assign(new Error('Scrollbar insets on a shared subgrid axis need an adapter'),{code:'U_LAYOUT_SUBGRID',box,region:state.region,axis:'inline'});
        // Root scrollbars reduce the viewport; local scrollbars reduce the content box.
        const available=box.documentRoot ? {...incoming,inline:diff(incoming.inline,scalar(frame.inlineSize)),block:incoming.block ? diff(incoming.block,scalar(frame.blockSize)) : null,scrollbarFrame:active,...(record ? {$rootFrame:record} : {})} : {...incoming,scrollbarFrame:active};
        if(emit && (active || ['auto','scroll'].includes(style['overflow-x']) || ['auto','scroll'].includes(style['overflow-y']))) scrollbars.push({box:box.label,path:box.path,...frame,viewport:Boolean(box.documentRoot),...ranges(state.region)});
        const edge = (sides: string[]) => sides.map(side => sum(spacing(style[`padding-${side}`]), scalar(px(style[`border-${side}`])))).reduce(sum, scalar(0));
        const cssInlineEdges=edge(['left','right']),cssBlockEdges=edge(['top','bottom']);
        const inlineEdges = sum(cssInlineEdges,scalar(box.documentRoot ? 0 : frame.inlineSize)), blockEdges = sum(cssBlockEdges,scalar(box.documentRoot ? 0 : frame.blockSize));
        // The preferred width (a viewport unit or calc() may split the region), as a border-box size.
        // A grid item (or block-flow child) with an aspect-ratio, a definite height and an auto width is not
        // stretched: justify-self: normal behaves as start for it, and its width follows the ratio (Grid §6.2, CSS
        // Sizing 4; measured). Flex items stretch on the cross axis or size by flex: not this case.
        const ratioWidth = block && style['inline-size'] === 'auto' && ratioOf(style) && /^\d+(?:\.\d+)?px$/.test(String(style['block-size'])) && available.gridItem && !available.flexItem
          && ['auto', 'normal'].includes(String(style['justify-self'] ?? 'auto')) && style.direction !== 'rtl' && !available.autoMargins?.inline;
        const ratioInline = () => {
          const h = length(style['block-size'], (available.percentBlock ?? available.block)!, style), r = ratioOf(style);
          // ratio = height / width, on the box named by box-sizing.
          return style['box-sizing'] === 'content-box' ? sum(times(h, div(one, r!)), cssInlineEdges) : times(h, div(one, r!));
        };
        const preferredPieces = (style['inline-size'] === 'auto' ? [{ region: state.region, value: ratioWidth ? ratioInline() : available.inline }] : lengthPieces(style['inline-size'], available.percentInline ?? available.inline, state.region, style))
          .map((piece: any) => ({ ...piece, value: style['inline-size'] !== 'auto' && style['box-sizing'] === 'content-box' ? sum(piece.value, cssInlineEdges) : piece.value }));
        const minimum = style['min-inline-size'] === 'auto' ? zero : px(style['min-inline-size']);
        const minimumBorderBox = sum(scalar(minimum), style['box-sizing'] === 'content-box' ? cssInlineEdges : scalar(0));
        const capped = style['max-inline-size'] !== 'none' ? preferredPieces.flatMap((piece: any) => lengthPieces(style['max-inline-size'], available.percentInline ?? available.inline, piece.region, style).flatMap((cap: any) => minimumOf(cap.region, piece.value, sum(cap.value, style['box-sizing'] === 'content-box' ? cssInlineEdges : scalar(0))))) : preferredPieces;
        const preferredStates = capped.flatMap((c: Piece) => cmp(minimum, zero) > 0 ? maximum(c.region, c.value, minimumBorderBox) : [c]);
        const edgeExplanation = (axis: string) => () => explanation(sizeChain([...parents, { box, style }], axis, { hostInset: options.hostInset }), sizeProperties(axis).filter(property => /^(?:padding|border)-/.test(property)).map(property => fact(box, style, property)));
        for (const proposal of preferredStates) if (emit) obligation(proposal.value, inlineEdges, box, proposal.region, 'E_LAYOUT_BOX_EDGES', 'inline', true, edgeExplanation('inline'));
        const contentStates = preferredStates.flatMap((proposal: Piece) => clamp(proposal.region, diff(proposal.value, inlineEdges)));
        for (const content of contentStates) {
          const inline = sum(content.value, inlineEdges), contentInline = content.value;
          // A text field's placeholder measured with its font (placeholderInlineSize): wider than the field's content
          // box, its end is cut off (the hint the user reads before typing).
          if (emit && box.contract?.placeholderInlineSize !== undefined && !layoutWarnings.some(w => w.code === 'W_A11Y_PLACEHOLDER_CLIPPED' && w.path === box.path)) {
            const cut = clip(content.region, diff(scalar(box.contract.placeholderInlineSize), contentInline), true);
            if (cut) { const p = sample(cut); layoutWarnings.push({ code: 'W_A11Y_PLACEHOLDER_CLIPPED', severity: 'warning', box: box.label, path: box.path, needs: box.contract.placeholderInlineSize,
              message: `${box.label}'s placeholder needs ${box.contract.placeholderInlineSize}px but the field shows ${number(evaluate(contentInline, p))}px at viewport ${number(p.x)}px: its end is cut off. Shorten the placeholder (or put the hint in a label) or widen the field`, ...ranges(cut) }); }
          }
          let fixedBlock = null;
          if (block) {
            if (style['block-size'] !== 'auto') fixedBlock = /^\d+(?:\.\d+)?(?:px|%)$/.test(style['block-size']) ? length(style['block-size'], (available.percentBlock ?? available.block)!, style) : scalar(zero);
            // aspect-ratio with an auto block-size (an img, or a box with no content): the block size follows the
            // inline size, on the box named by box-sizing (the content box by default).
            else if (ratioOf(style) && (['img', 'video'].includes(box.tag) || (!(box.children ?? []).length && !box.text && !box.inline?.length))) {
              const r = ratioOf(style);
              // Where the container sets the block size, it wins over the ratio (measured: a growing column flex item,
              // and a grid item with an explicit align-self: stretch, take the container's size); that is not modeled.
              const parentStyle = parents.at(-1)?.style;
              const explicitStretch = String(style['align-self']) === 'stretch' || (['auto', 'normal'].includes(String(style['align-self'] ?? 'auto')) && String(parentStyle?.['align-items']) === 'stretch');
              const growing = available.flexItem?.main === 'block' && cmp(q(String(style['flex-grow'] ?? '0')), zero) > 0;
              // (A flex row stretches its items by default: align-items normal; measured: a ratio item is the line's height.)
              const rowStretch = available.flexItem?.main === 'inline' && available.alignBlock === undefined;
              if (growing || rowStretch || (explicitStretch && available.gridItem)) throw Object.assign(new Error(`${box.label}: aspect-ratio with an auto height where its container ${growing ? 'grows it (flex-grow in a column)' : 'stretches it (align-self: stretch, or a flex row\'s default)'} is not modeled`), { code: 'U_LAYOUT_CSS', box });
              fixedBlock = style['box-sizing'] === 'border-box' ? times(inline, r!) : sum(times(contentInline, r!), cssBlockEdges);
            }
            // aspect-ratio on a box with content: the ratio sets the height, raised to the content's by the automatic
            // minimum in some layouts and not in others (measured: a grid item with a 30px child is 30px, a flex container
            // whose content is 38px follows the ratio's 20px); that is not modeled.
            else if (ratioOf(style) && ((box.children ?? []).length || box.text || box.inline?.length)) throw Object.assign(new Error(`${box.label}: aspect-ratio on a box with content (its height is the ratio's or its content's) is not modeled; give it a height, or put the ratio on an empty box`), { code: 'U_LAYOUT_CSS', box });
            // An absolute box is not stretched by its containing block: an auto height is its content's (CSS 2 §10.6.4).
            else if (!available.root && available.block && available.alignBlock === undefined && style.position !== 'absolute') fixedBlock = available.block;
            // A container raised to its min-height keeps that height also when it is aligned (not stretched) in its area
            // (measured: align-self: center on a 38px flex container with min-height: 50px is 50px tall).
            else if (available.$minRaised && (available.$raisedBlock || available.block)) fixedBlock = available.$raisedBlock ?? available.block;
            // Size containment: the content height is contain-intrinsic-height when that is a length (measured in Chromium,
            // Firefox and WebKit, e2e/layout-grid-cyclic-percentage.spec.mjs), else none; auto <length> is not modeled.
            else if (style['container-type'] === 'size') {
              const intrinsicHeight = String(style['contain-intrinsic-block-size'] ?? 'none');
              if (intrinsicHeight === 'none' || intrinsicHeight === '0') fixedBlock = blockEdges;
              else if (/^\d+(?:\.\d+)?px$/.test(intrinsicHeight)) fixedBlock = sum(blockEdges, scalar(px(intrinsicHeight)));
              else throw Object.assign(new Error(`${box.label}: container-type: size with contain-intrinsic-height: ${intrinsicHeight} is not modeled`), { code: 'U_LAYOUT_CSS', box });
            }
            if (style['block-size'] !== 'auto' && style['box-sizing'] === 'content-box') fixedBlock = sum(fixedBlock, cssBlockEdges);
          }
          const maxBlock = block && /^\d+(?:\.\d+)?px$/.test(style['max-block-size']) ? sum(scalar(px(style['max-block-size'])), style['box-sizing'] === 'content-box' ? cssBlockEdges : scalar(0)) : null;
          // A block-size with viewport units, min()/max()/clamp() may split the region (a single piece otherwise).
          const contentEdges = style['box-sizing'] === 'content-box' ? cssBlockEdges : scalar(0);
          const blockPieces = block && style['block-size'] !== 'auto' && !/^\d+(?:\.\d+)?(?:px|%)$/.test(style['block-size'])
            ? lengthPieces(style['block-size'], available.percentBlock ?? available.block, content.region, style).map((piece: any) => ({ region: piece.region, value: sum(piece.value, contentEdges) }))
            : [{ region: content.region, value: fixedBlock }];
          const fixedPieces = blockPieces.flatMap((piece: any) => !(block && style['max-block-size'] !== 'none' && piece.value && !available.$boundedBlock) ? [piece]
            : lengthPieces(style['max-block-size'], available.percentBlock ?? available.block, piece.region, style).flatMap((cap: any) => minimumOf(cap.region, piece.value, sum(cap.value, contentEdges))));
          // min-block-size (content-box value, outer minus edges): wins over max-block-size, so it is applied after it.
          const minBlock = block && !['auto', '0', '0px'].includes(String(style['min-block-size'])) && !available.flexBlockMinimum && !available.$minNatural
            ? (region: Region) => lengthPieces(style['min-block-size'], available.percentBlock ?? available.block, region, style).map((m: any) => ({ region: m.region, value: diff(sum(m.value, contentEdges), blockEdges) })) : null;
          const raisedPieces = !minBlock ? fixedPieces : fixedPieces.flatMap((piece: Piece<Expression | null>) => !piece.value ? [piece] : minBlock(piece.region).flatMap((m: any) => maximum(m.region, piece.value!, sum(m.value, blockEdges))));
          const blockStates = raisedPieces.flatMap((piece: Piece<Expression | null>): Piece<Expression | null>[] => piece.value ? clamp(piece.region, diff(piece.value, blockEdges)) : [{ region: piece.region, value: null }]);
          for (const piece of fixedPieces) if (piece.value && emit) obligation(piece.value, blockEdges, box, piece.region, 'E_LAYOUT_BOX_EDGES', 'block', true, edgeExplanation('block'));
          for (const bs of blockStates) {
            // An aligned (not stretched) box whose height is its content's: the content is laid out from the start edge,
            // and finish moves the box's descendants by the alignment offset once the height is known.
            const deferAlign = !bs.value && available.alignBlock !== undefined && Boolean(available.origin) && emit;
            if (deferAlign) { if (!deferredAligns.has(available)) deferredAligns.set(available, []); deferredAligns.get(available).push(bs.region); }
            refuseJustify(box, style, available, parents);
            if (emit && (deferAlign || style.direction === 'rtl' || linearOf(style) || /^(?:rotate|linear)-any\(/.test(String(style.transform)))) movedLater.push(bs.region);
            const origin=resolvedOrigin(style,deferAlign ? { ...available, $startForNow: true } : available,inline,bs.value ? sum(bs.value,blockEdges) : null,parents);
            const contentOrigin=offset(origin,edge(['left']),edge(['top']));
            // A transformed box is the containing block of its absolute descendants, like a positioned one.
            // Checklist D2: in block flow, a child's percentage height resolves against this box's height when that is
            // definite (a declared height, clamped by min/max): the used content height. Otherwise it computes to auto.
            // ($blockFlow is set below, where block flow becomes a one-column grid; the declared height is known here.)
            const blockFlowPercent = bs.value && (style['block-size'] !== 'auto' || available.definiteBlock) ? bs.value : null;
            const knownBlock = bs.value, own = { box, style, inline: contentInline, block: knownBlock, positioned:style.position!=='static' || containsFixed(style),
              contentOrigin,paddingOrigin:offset(origin,scalar(px(style['border-left'])),scalar(px(style['border-top']))),
              subgrid:style['grid-template-columns']==='subgrid' || style['grid-template-rows']==='subgrid',
              pageFlow: pageFlow(box, style, available, parents),
              clipped:!(box.documentRoot && available.root) && (!['visible','clip'].includes(style['overflow-x']) || !['visible','clip'].includes(style['overflow-y'])), clipScope: !(box.documentRoot && available.root) && (style['overflow-x'] === 'clip' || style['overflow-y'] === 'clip'),
              paddingInline:diff(inline,scalar(add(px(style['border-left']),px(style['border-right'])))),
              paddingBlock:knownBlock ? diff(sum(knownBlock,blockEdges),scalar(add(px(style['border-top']),px(style['border-bottom'])))) : null,
              type: style['container-type'], names: style['container-name'] === 'none' ? [] : style['container-name'].split(/\s+/) };
            if (columnsOfContainer) {
              try { style = own.style = frAutoMinimums(box, { ...style, ...columnsOfContainer } as Styles, bs.region, parents, false, undefined, own); }
              catch (error: any) {
                if (error.styleParts?.length > 1 && ++styleSplits <= 64) { for (const part of error.styleParts) blockStates.push({ ...bs, region: part }); continue; }
                if (!columnsOfContainer.$implicitColumn) throw error;
                implicitColumnUnknowns.set(box, error); style = own.style = { ...style, 'grid-template-columns': 'none', $implicitColumn: false } as any;
              }
            }
            const ancestors = [...parents, own];
            if (rendered) placeLegend(rendered, origin!, bs.region, ancestors, emit);
            // A fixed table narrower than its px columns grows past its width; the grid cannot follow that.
            // An automatic table shares a width below its px columns by content (not modeled), and one with an auto
            // width shrinks to a narrower container: Unknown there.
            if (emit && style.tableAutoMinimum) { const narrow = clip(bs.region, diff(sum(scalar(style.tableAutoMinimum), scalar(style.tableGaps)), contentInline), true); if (narrow) diagnostics.push({ code: 'U_LAYOUT_TABLE', severity: 'unknown', message: `${box.label} is narrower than its px columns; automatic layout then shares the width by content`, box: box.label, path: box.path, source: box.source, ...ranges(narrow) }); }
            if (emit && style.tableShrink && available.inline) { const narrow = clip(bs.region, diff(scalar(style.tableShrink), available.inline), true); if (narrow) diagnostics.push({ code: 'U_LAYOUT_TABLE', severity: 'unknown', message: `${box.label} has an automatic width wider than its container here, where it shrinks by content`, box: box.label, path: box.path, source: box.source, ...ranges(narrow) }); }
            if (emit && style.tableColumns) obligation(diff(contentInline, scalar(style.tableGaps)), scalar(style.tableColumns), box, bs.region, 'E_LAYOUT_TABLE_WIDTH', 'inline');
            const { axes: inheritedAxes, regions: geometryRegions } = subgridGeometry(style, box, available, bs.region, emit);
            for (const geometryRegion of geometryRegions) {
              // Even an empty Grid has explicit tracks and contributes their
              // height/overflow. Only ordinary leaves use intrinsic height.
              if (!box.children.length && style.display !== 'grid') {
                let heights = !block ? [{ region: geometryRegion, value: null }] : knownBlock ? [{ region: geometryRegion, value: knownBlock }] : intrinsic(box, contentInline, geometryRegion);
                // A line clamp caps the text's height at N lines; where the text needs more, the rest is cut off (a warning).
                if (style.$lineClamp && !knownBlock) heights = heights.flatMap((h: any) => h.value ? minimumOf(h.region, h.value, scalar(mul(q(String(style.$lineClamp)), px(style['line-height'])))).map(c => {
                  const cut = clip(c.region, diff(h.value, c.value), true);
                  if (cut && !layoutWarnings.some(w => w.code === 'W_LAYOUT_LINE_CLAMPED' && w.path === box.path)) { const p = sample(cut); layoutWarnings.push({ code: 'W_LAYOUT_LINE_CLAMPED', severity: 'warning', box: box.label, path: box.path, lines: style.$lineClamp, message: `${box.label} is clamped to ${style.$lineClamp} lines and its text needs ${number(div(evaluate(h.value, p), px(style['line-height'])))} at viewport ${number(p.x)}px: the rest of the text is cut off (keep the full text available elsewhere, such as the page the card links to)`, ...ranges(cut) }); }
                  return c;
                }) : [h]);
                // A content height above max-block-size is capped; the content then has to fit (or overflow by contract).
                if (maxBlock && !knownBlock) heights = heights.flatMap((h: any) => h.value ? minimumOf(h.region, h.value, diff(maxBlock, blockEdges)).map(c => {
                  if (c.value !== h.value && emit) obligation(c.value, h.value, box, c.region, 'E_LAYOUT_CONTENT', 'block', (box.contract?.overflowBlock ?? 'fit') === 'fit');
                  return c;
                }) : [h]);
                // An upper bound of the text's height (lines: N) decides the box only where a min-height holds it: the height is
                // then the min-height's whatever the lines are; elsewhere it lies somewhere between one line and the bound.
                if (box.contract?.intrinsicBlockUpperBound && !knownBlock) {
                  const short = `${box.label}'s text may take from one line to ${box.contract.textMetrics?.linesBound?.lines} lines (lines: N), so its height is not decided: give it a min-height that holds them (or a height)`;
                  if (!minBlock || style.$lineClamp) { if (heights.some((h: any) => h.value)) unknown('U_LAYOUT_TEXT_LINES', short, undefined, box); heights = heights.map((h: any) => ({ ...h, value: null })); }
                  else heights = heights.flatMap((h: any) => h.value ? minBlock(h.region).flatMap((m: any) => { if (clip(m.region, diff(h.value, m.value), true)) unknown('U_LAYOUT_TEXT_LINES', short, undefined, box); return [{ region: m.region, value: m.value }]; }) : [h]);
                }
                if (minBlock && !knownBlock) heights = heights.flatMap((h: any) => h.value ? minBlock(h.region).flatMap((m: any) => maximum(m.region, h.value, m.value)) : [h]);
                // A button's text (and its inline boxes) is centred in a content height that may exceed the text's: half
                // the free space below the text's own height (its intrinsic block size), or 0 where it overflows. The
                // text's consumers (inline boxes, text extents, the text checks) start its first line there ($contentLead).
                const centreText = style.$buttonCentre && block && (box.text || (box.inline ?? []).length) && (knownBlock ? mayExceedContent(style, available, knownBlock) : Boolean(minBlock));
                for (const h of heights) {
                  // (Without an intrinsicBlockSize contract the lead is not known: the text lies somewhere in the content box,
                  // which is what its consumers take for it ($contentLeadUnknown).)
                  const leadUnknown = centreText && h.value && box.contract?.intrinsicBlockSize === undefined;
                  for (const lead of centreText && h.value && !leadUnknown ? intrinsic(box, contentInline, h.region).flatMap((t: Piece) => clamp(t.region, times(diff(h.value, t.value), div(one, q(2))))) : [{ region: h.region, value: null }])
                    results.push(finish(box, lead.value ? { ...style, $contentLead: lead.value } : leadUnknown ? { ...style, $contentLeadUnknown: true } : style as any, lead.region, inline, contentInline, h.value ? sum(h.value, blockEdges) : null, h.value, available, parents, emit));
                  // Absolute ::before/::after of the leaf, against the nearest positioned box (this leaf when it is).
                  for (const kind of box.absolutePseudo ?? []) {
                    const leafOwn = { ...own, paddingBlock: own.paddingBlock ?? (h.value ? diff(sum(h.value, blockEdges), scalar(add(px(style['border-top']), px(style['border-bottom'])))) : null) };
                    const chain = [...parents, leafOwn], containing = chain.findLast(a => a.positioned);
                    if (!block || !containing?.paddingBlock || containing.subgrid || chain.some(a => a.clipped)) throw Object.assign(new Error(`${box.label}::${kind} is absolutely positioned without an owned non-scrolling, unclipped containing block`), { code: 'U_LAYOUT_PSEUDO' });
                    const pbox = { ...box, origin: box, path: `${box.path}/${kind === 'before' ? -1 : 0}`, label: `${box.label}::${kind}`, children: [], inline: undefined, text: false, contract: undefined, pseudo: kind, absolutePseudo: undefined,
                      named: undefined, focusable: false, tabIndex: undefined, role: undefined, href: undefined, ariaHidden: undefined, id: undefined };
                    solve(pbox, { inline: containing.paddingInline!, block: containing.paddingBlock, containingBlock: { path: containing.box.path, inline: containing.paddingInline, block: containing.paddingBlock, origin: containing.paddingOrigin } }, h.region, chain, style, emit);
                  }
                }
                continue;
              }
              // Block flow: a display: block container whose children are all block-level, with no vertical margins
              // to collapse, lays them out as a one-column grid whose rows do not stretch (align-content: start) —
              // measured equal in Chromium for widths, %, horizontal margins, padding, borders, nested grids and images.
              // Its gaps and grid properties do not apply. Auto margins with an auto width fill, cap and center (below).
              // align-content applies to block containers (measured): center and end move the content; the rest is start.
              // justify-items on a block container aligns its block-level children and shrinks an auto width to fit
              // (measured: justify-items: end puts an empty child at the right edge, 0px wide); that is not modeled.
              { const row = inlineRow(box, style, bs.region, ancestors);
                // (A button's line of boxes is centred in a height that may exceed the line's: declared, raised by an
                // aspect-ratio or size containment, or stretched by a grid area or flex line; the flex row does not do
                // that. An auto-height block-flow child's row is its own content.)
                if (row && style.$buttonCentre && mayExceedContent(style, available, knownBlock)) throw Object.assign(new Error(`${box.label} is a button whose content (a line of inline-level boxes) is centred vertically in its height, which is not modeled for such a line; make it a flex or grid container`), { code: 'U_LAYOUT_CSS', box });
                if (row) style = row as any; }
              if (style.display === 'block' && !box.text && !['normal', 'stretch', 'legacy', 'auto'].includes(String(style['justify-items'] ?? 'normal'))) { alignBrowserDependent(box, 'justify-items', style['justify-items']); throw Object.assign(new Error(`${box.label}: justify-items: ${style['justify-items']} on a block container aligns its children and shrinks them to fit, which is not modeled`), { code: 'U_LAYOUT_CSS', box }); }
              if (style.display === 'block' && !box.text) style = { ...style, display: 'grid', 'grid-template-columns': 'minmax(0,1fr)', 'grid-template-rows': 'none', 'grid-auto-rows': 'auto', 'grid-auto-flow': 'row', 'grid-template-areas': 'none', 'align-content': ['center', 'safe center'].includes(String(style['align-content'])) ? 'center' : ['end', 'flex-end'].includes(String(style['align-content'])) ? 'end' : 'start', 'justify-content': 'normal', 'align-items': 'normal', 'justify-items': 'normal', 'row-gap': 'normal', 'column-gap': 'normal', $blockFlow: true, $alignContent: style['align-content'] } as any;
              if (!['grid', 'flex'].includes(style.display)) { issue('E_LAYOUT_CONTAINER', 'Layout containers must use grid or the flex subset', box, bs.region); continue; }
              const isFlex = style.display === 'flex';
              if (!isFlex && !['row', 'row dense', 'dense', 'column', 'column dense'].includes(String(style['grid-auto-flow']))) throw new Error('Only row auto-placement, and column auto-placement over listed rows, is supported (sparse or dense)');
              // Child boxes per region. display: contents is replaced by its
              // children, which inherit from it (the element tree) but are
              // laid out as items of this container.
              // (Reported, such as a hidden child, only by the collection of the layout itself: a measurement collects them again.)
              const reporting = emit, collect = (region: Region, emit: boolean = reporting) => {
                let states: any = [{ region, children: [] }];
                const visit = (child: Box, inheritedStyle: any) => {
                  states = bounded(states.flatMap((s: any) => styles(child, s.region, ancestors, inheritedStyle, false).flatMap(c => {
                    if (child.tableCell || child.tableCaption) c = { ...c, style: tablePlacement(child, c.style) };
                    if (child.tablePart && ['table-row-group', 'table-header-group', 'table-footer-group', 'table-row'].includes(c.style.display)) c = { ...c, style: { ...c.style, display: 'contents' } };
                    if (c.style.display === 'none') {
                      recordHidden(child, c.region, emit);
                      return [{ region: c.region, children: s.children }];
                    }
                    // F53: in block flow, an in-flow box's auto margin-top / margin-bottom are 0 (CSS 2.2 §10.6.3; measured in
                    // Chromium, Firefox and WebKit, also in a flow-root or overflow: hidden parent): no vertical centring.
                    if (style.$blockFlow && !['absolute', 'fixed'].includes(c.style.position) && !c.style.$fixed && c.style.display !== 'contents') {
                      const autos = ['margin-top', 'margin-bottom'].filter(key => String(c.style[key]) === 'auto');
                      if (autos.length) {
                        c = { ...c, style: { ...c.style, ...Object.fromEntries(autos.map(key => [key, '0'])) } };
                        if (!child.pseudo && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === child.path && w.properties.includes(autos[0])))
                          layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: child.label, path: child.path, properties: autos, css: autos.filter(key => c.style.$sources?.[key]).map(key => ({ property: key, file: c.style.$sources[key].file, line: c.style.$sources[key].line, selector: c.style.$sources[key].selector })),
                            message: `${child.label}: ${autos.join(' and ')}: auto ${autos.length === 1 ? 'is' : 'are'} 0 in block flow (its parent ${box.label} is display: block), so it is not centred or pushed down vertically. Make the parent display: flex (or grid) for auto margins to take the free space` });
                      }
                    }
                    // The inline boxes keep their own sizes when the row's horizontal positions are resolved.
                    if (style.$inlineRow) {
                      if (!atomicInline(c.style)) throw Object.assign(new Error(`${child.label} is inline-level inside the block container ${box.label}: its line layout is not modeled`), { code: 'U_LAYOUT_INLINE', box: child, region: c.region });
                      c = { ...c, style: ({ ...c.style, $inlineLevel: false, $inlineRowItem: true, 'flex-grow': '0', 'flex-shrink': '0', 'flex-basis': 'auto', 'align-self': 'auto', order: '0' } as any) };
                    }
                    if (c.style.display !== 'contents') return [{ region: c.region, children: [...s.children, { box: child, style: c.style, inherited: inheritedStyle }] }];
                    if (child.text || child.contract || child.targets?.length) throw new Error('display: contents with text, contracts or noshift targets needs anonymous or absent boxes');
                    if (['inline-size', 'size'].includes(String(c.style['container-type']))) throw Object.assign(new Error(`${child.label}: container-type on a display: contents box, which has no size for a container query to ask for, is not modeled`), { code: 'U_LAYOUT_QUERY', box: child });
                    if (generatesInFlow(child, c.style, c.region, ancestors)) throw Object.assign(new Error(`${child.label} has no box of its own, and its ::before or ::after generates one beside its children, which is not modeled`), { code: 'U_LAYOUT_PSEUDO', box: child });
                    if (emit) contentsInert(child, c.style, c.region);
                    if (emit && child.tablePart) tableRowRadius(child, c.style);
                    if (emit && child.tablePart && droppedOf(c.style, 'aspect-ratio').length) aspectInert(child, c.style);
                    return [{ region: c.region, children: s.children, contents: c.style }];
                  })));
                  const nested: any = states.filter((state: any) => state.contents);
                  if (!nested.length) return;
                  if (nested.length !== states.length) throw new Error('display: contents that varies across regions is outside the subset');
                  const contentsStyle = nested[0].contents;
                  for (const state of states) delete state.contents;
                  for (const grandchild of child.children) visit(grandchild, contentsStyle);
                };
                // ::before/::after: an empty, absolutely positioned box with explicit sizes (decorative layers, overlays)
                // takes part as a child painted before or after the others; generated text is not modeled.
                const pseudo = (kind: string) => {
                  const pbox = { ...box, origin: box, tag: box.tag, path: `${box.path}/${kind === 'before' ? -1 : box.children.length}`, label: `${box.label}::${kind}`, children: [], inline: undefined, text: false, contract: undefined, pseudo: kind,
                    named: undefined, focusable: false, tabIndex: undefined, role: undefined, href: undefined, ariaHidden: undefined, id: undefined };
                  states = bounded(states.flatMap((s: any) => styles(pbox, s.region, ancestors, style, false, false, new Set([`::${kind}`])).map(c => {
                    const content = c.style.content ?? 'none';
                    if (content === 'none' || c.style.display === 'none') return { region: c.region, children: s.children };
                    // Generated text in a grid/flex container is an item of its own: sized by a selector::kind contract.
                    if (content.startsWith('text:')) {
                      const sized = pseudoContracts.find(p => p.kind === kind && matches(p.base, box));
                      if (!sized || c.style.position !== 'static') throw Object.assign(new Error(`${pbox.label} generates text${sized ? ' out of flow' : '; give it a contract (' + box.label + '::' + kind + ')'}`), { code: 'U_LAYOUT_PSEUDO' });
                      const tbox = { ...pbox, text: true, textContent: content.slice(5), generated: { [kind]: content.slice(5) }, contract: sized.contract, contractSelector: sized.selector };
                      return { region: c.region, children: kind === 'before' ? [{ box: tbox, style: c.style, inherited: style }, ...s.children] : [...s.children, { box: tbox, style: c.style, inherited: style }] };
                    }
                    if (c.style.position !== 'absolute') throw Object.assign(new Error(`${pbox.label} is generated in flow; only absolutely positioned generated boxes are modeled`), { code: 'U_LAYOUT_PSEUDO' });
                    return { region: c.region, children: kind === 'before' ? [{ box: pbox, style: c.style, inherited: style }, ...s.children] : [...s.children, { box: pbox, style: c.style, inherited: style }] };
                  })));
                };
                if (!box.pseudo) pseudo('before');
                // A closed details renders only its first summary (measured); an open attribute set by script is Unknown.
                if (box.tag === 'details' && box.detailsOpen === 'dynamic') throw Object.assign(new Error(`${box.label}: whether this details is open is decided at run time`), { code: 'U_LAYOUT_ELEMENT', box });
                // An open one renders that summary first and the rest after it, whatever the DOM order (measured).
                const summary = box.tag === 'details' ? box.children.find(child => child.tag === 'summary') : null;
                // (A select's options are drawn by the control, not laid out in it.)
                for (const child of summary ? [summary, ...box.children.filter(child => child !== summary)] : box.tag === 'select' && !box.pseudo ? [] : box.children) if (child !== rendered?.box && !(box.tag === 'details' && box.detailsOpen === false && child !== summary)) visit(child, style);
                if (!box.pseudo) pseudo('after');
                if (style.$inlineRow) for (const state of states) for (const child of state.children) if (child.box.pseudo) throw Object.assign(new Error(`${child.box.label} is generated on the line of ${box.label}'s inline-level boxes: that line layout is not modeled`), { code: 'U_LAYOUT_INLINE', box, region: state.region });
                // order: items are laid out (and painted) in order-modified document order, a stable sort by order. Modeled
                // where in-flow items cannot overlap (so paint order does not matter): flex items, and grid items that are
                // all auto-placed; with a transform or relative offsets on a reordered item it stays Unknown. Tab order
                // still follows the DOM (visual-order reports the difference). Block flow ignores order (measured in
                // Chromium, Firefox and WebKit), though it is laid out here as a one-column grid.
                for (const state of states) {
                  if (style.$blockFlow || state.children.every((child: any) => child.style.order === '0')) continue;
                  const reject = (why: string) => { throw Object.assign(new Error(`order changes the item sequence; ${why}`), { code: isFlex ? 'U_LAYOUT_FLEX' : 'U_LAYOUT_CSS', box }); };
                  if (state.children.some((child: any) => !/^-?\d+$/.test(String(child.style.order)))) reject('only integer order values are modeled');
                  if (!isFlex && state.children.some((child: any) => child.style['grid-column'] !== 'auto' || child.style['grid-row'] !== 'auto' || child.style['grid-area'] && child.style['grid-area'] !== 'auto')) reject('with explicitly placed grid items (which may overlap) it is not modeled');
                  if (state.children.some((child: any) => child.style.transform !== 'none' || (child.style.position === 'relative' && ['top', 'left', 'right', 'bottom'].some(k => child.style[k] !== 'auto')))) reject('with transformed or offset items (whose paint order matters) it is not modeled');
                  state.children = [...state.children].sort((a: StyledBox, b: StyledBox) => Number(a.style.order) - Number(b.style.order));
                }
                return states;
              };
              if (isFlex) {
                const readBefore = intrinsicReads;
                // A column breaks into lines only against a height its items do not fit in. With no height, or one that holds
                // them all, and its one line stretched, it is a column that does not wrap (measured in Chromium, Firefox
                // and WebKit). An item sized by a percentage of the height may be taller there than measured without one.
                const flexed = { box, region: geometryRegion, inline, contentInline, blockEdges, available, parents, ancestors, contentOrigin, collect };
                const column = style['flex-wrap'] === 'wrap' && style['flex-direction'] === 'column' && ['normal', 'stretch'].includes(String(style['align-content'] ?? 'normal'))
                  ? { ...style, 'flex-wrap': 'nowrap' } as Styles : null;
                const oneLine = column && (!knownBlock ? String(style['max-block-size'] ?? 'none') === 'none'
                  : collect(geometryRegion, false).every((state: any) => state.children.every((child: StyledBox) => ['block-size', 'min-block-size', 'flex-basis'].every(key => !String(child.style[key]).includes('%'))))
                    && layoutFlex({ ...flexed, style: column, knownBlock: null, emit: false }).every((natural: any) => natural.block && !clip(natural.region, diff(natural.block, sum(knownBlock, blockEdges)), true)));
                for (const result of layoutFlex({ ...flexed, style: oneLine ? column : style, knownBlock, emit })) results.push(result);
                if (String(style['flex-wrap']) !== 'nowrap' && !oneLine && intrinsicReads !== readBefore) intrinsicWrapped.add(box.path);
                continue;
              }
              // Checklist D2: percentage tracks and gaps of a container whose size on that axis is one constant (a px width,
              // a declared px height): written as px. Columns and column-gap against the content width; rows and row-gap
              // against the content height where the height is declared (otherwise a percentage row is auto: not modeled).
              {
                const constantOf = (e: any) => e && cmp(e.x, zero) === 0 && cmp(e.y, zero) === 0 ? e.b : null;
                const inlineBasis = constantOf(contentInline), blockBasis = style['block-size'] !== 'auto' ? constantOf(knownBlock) : null;
                const share = (token: string, basis: Rational) => /^\d+(?:\.\d+)?%$/.test(token) && basis ? `${lengthText(mul(basis, div(q(token.slice(0, -1)), q(100))))}px` : token;
                const exactShare = (token: string, basis: Rational) => { const v = mul(basis, div(q(token.slice(0, -1)), q(100))); return /^\d+(?:\.\d{1,20})?$/.test(String(number(v))) && cmp(q(String(number(v))), v) === 0; };
                const rewrite = (key: string, basis: Rational | null | undefined) => {
                  const text = String(style[key] ?? '');
                  if (!/%/.test(text) || !basis || /\bmin\(/.test(text) || /auto-(?:fill|fit)/.test(text)) return;
                  let list; try { list = expandTracks(text); } catch { return; }
                  if (list.some(t => /%/.test(t) && (!/^\d+(?:\.\d+)?%$/.test(t) || !exactShare(t, basis)))) return;
                  style = { ...style, [key]: list.map(t => share(t, basis)).join(' ') };
                };
                rewrite('grid-template-columns', inlineBasis); rewrite('grid-template-rows', blockBasis);
                for (const [key, basis] of [['column-gap', inlineBasis], ['row-gap', blockBasis]])
                  if (/^\d+(?:\.\d+)?%$/.test(String(style[key])) && basis && exactShare(String(style[key]), basis)) style = { ...style, [key]: share(String(style[key]), basis) };
              }
              const sharedColumns = inheritedAxes.inline;
              // Flex: the items' flex properties define one row of tracks.
              // repeat(auto-fill, T) with T = Lpx or minmax(Lpx | min(Lpx, 100%), Nfr): as many tracks as fit at their
              // minimum, at least one (css-grid-1 §7.2.3.2). The count is a region split on the container width.
              const autoRepeat = !sharedColumns && /^\s*repeat\(\s*auto-(fill|fit)\s*,(.*)\)\s*$/.exec(String(style['grid-template-columns']));
              let plans: { region: Region; columns: any[]; fitItems?: number }[];
              if (autoRepeat) {
                // auto-fit collapses the tracks no item occupies (and their gaps): with k auto-placed single-span items
                // it is auto-fill capped at k tracks (measured). The item count is checked per state below.
                const fitItems = autoRepeat[1] === 'fit' ? (box.children ?? []).filter(child => !child.pseudo).length : null;
                const [track]: any[] = tracks(autoRepeat[2].trim());
                const size = track.fixed ?? track.min;
                if (!size || cmp(size, zero) <= 0) throw Object.assign(new Error(`repeat(auto-fill, ${autoRepeat[2].trim()}) needs a px or minmax(px, fr) track`), { code: 'U_LAYOUT_CSS' });
                const gapPx = gapSize(style['column-gap']), step = sum(scalar(size), gapPx);
                
                const most = Math.min(64, Math.max(1, Math.floor(Math.max(...geometryRegion.vertices.map(v => Number(number(div(evaluate(sum(contentInline, gapPx), v), evaluate(step, v)))))))));
                plans = [];
                for (let n = 1; n <= most; n++) {
                  // n tracks: n·size + (n−1)·gap ≤ W < (n+1)·size + n·gap (n = 1 also below one track: at least one).
                  let r = [geometryRegion];
                  if (n > 1) r = r.flatMap(x => partition(x, diff(contentInline, diff(times(step, q(n)), gapPx)), '>=').yes);
                  if (n < most) r = r.flatMap(x => partition(x, diff(contentInline, diff(times(step, q(n + 1)), gapPx)), '>=').no);
                  for (const region of r) plans.push({ region, columns: Array.from({ length: fitItems === null ? n : Math.max(1, Math.min(n, fitItems)) }, () => track), ...(fitItems !== null ? { fitItems } : {}) });
                }
              } else plans = [{ region: geometryRegion, columns: sharedColumns ? sharedColumns.values.map((value: Expression) => ({ definite: value })) :
                style['grid-template-columns'] === 'none' ? [] : tracks(style['grid-template-columns'] ?? 'none') }];
              for (const plan of plans) {
              const columns = plan.columns;
              const columnGap = gapSize(style['column-gap'], sharedColumns);
              const columnBases = columns.map((track: any) => scalar(track.fixed ?? track.edges ?? zero));
              const resolvedColumns = sharedColumns ? [{ region: plan.region, values: sharedColumns.values, required: trackArea(sharedColumns.values, columnGap, 0, columns.length) }] :
                flex(plan.region, contentInline, columns, times(columnGap, q(Math.max(0, columns.length - 1))), columnBases, false);
              const columnLayouts = !style.tableSharedUpTo ? resolvedColumns : resolvedColumns.flatMap(cs => {
                const wide = partition(cs.region, diff(scalar(style.tableSharedUpTo), contentInline), '>=');
                return [...wide.yes.map(region => ({ ...cs, region })), ...wide.no.map(region => ({ ...cs, region, unknown: 'its collapsed lines are an odd number of pixels wide, which WebKit splits in whole pixels; where the table is more than twice as wide as its contents, that moves its columns by more than a pixel (give the columns a width)' }))];
              });
              // justify-content distributes free space between tracks (positions only).
              const justified = columnLayouts.flatMap(cs => {
                const d = sharedColumns ? { lead: zero, extra: zero, negative: 'start' } : distribution(style['justify-content'], 'inline', columns.length);
                if (cmp(d.lead, zero) === 0 && cmp(d.extra, zero) === 0) return [{ ...cs, shift: { lead: scalar(0), extra: scalar(0) } }];
                const free = diff(contentInline, sum(total(cs.values), times(columnGap, q(Math.max(0, columns.length - 1)))));
                const split = partition(cs.region, free, '>=');
                return [...split.yes.map(region => ({ ...cs, region, shift: { lead: times(free, d.lead), extra: times(free, d.extra) } })),
                  ...split.no.map(region => ({ ...cs, region, shift: d.negative === 'start' ? { lead: scalar(0), extra: scalar(0) } : null }))];
              });
              for (const cs of justified) {
                // A piece of the column distribution with no affine form (automatic tables with percentage columns):
                // Unknown there, and nothing below is laid out in it.
                // Reported from any pass: a measuring pass that drops the region leaves no emitting pass to report it.
                if (cs.unknown) {
                  const d = { code: 'U_LAYOUT_TABLE', severity: 'unknown', message: `${box.label}: ${cs.unknown}`, box: box.label, path: box.path, source: box.source, ...ranges(cs.region) };
                  if (!diagnostics.some((x: any) => x.code === d.code && x.path === d.path && x.message === d.message && JSON.stringify(x.range) === JSON.stringify(d.range))) diagnostics.push(d);
                  continue;
                }
                if (emit) obligation(contentInline, cs.required, box, cs.region, 'E_LAYOUT_TRACKS', 'inline', mustFit(box, style, 'x'), () => explanation(sizeChain([...parents, { box, style }], 'inline', { hostInset: options.hostInset }), trackProperties('inline').map(property => fact(box, style, property))));
                const childStates: ChildrenState[] = collect(cs.region);
                for (const children of childStates) {
                  if (!block && children.children.some((child: any)=>child.style.position==='absolute')) throw new Error('Absolute boxes require both-axis analysis');
                  if (!columns.length && children.children.some((child: StyledBox)=>child.style.position!=='absolute')) throw implicitColumnUnknowns.get(box) ?? new Error('In-flow Grid children require explicit supported columns');
                  if (style.$blockFlow) {
                    const flow: StyledBox[] = children.children.filter((child: any) => child.style.position !== 'absolute');
                    // Two classic inline-level bugs, seen from the DOM and the computed styles alone (the line layout
                    // itself stays Unknown below): whitespace between inline-blocks in the source is a space between
                    // them, and an inline image sits on the baseline with the descender's room under it (measured).
                    const inlineKids = flow.filter((child: any) => child.style.$inlineLevel);
                    const fontless = ['0', '0px'].includes(String(style['font-size']));
                    // (Recorded from any pass: the line layout throws before the emitting one.)
                    if (inlineKids.length >= 2 && box.whitespace && !fontless && ['normal', 'nowrap', 'pre-line'].includes(String(style['white-space'])))
                      noteInlineGap(box, inlineKids, bs.region);
                    for (const img of inlineKids.filter((c: any) => c.box.tag === 'img' && String(c.style['vertical-align'] ?? 'baseline') === 'baseline'))
                      if (!fontless && !layoutWarnings.some(w => w.code === 'W_LAYOUT_IMAGE_BASELINE_GAP' && w.path === img.box.path))
                        layoutWarnings.push({ code: 'W_LAYOUT_IMAGE_BASELINE_GAP', severity: 'warning', box: img.box.label, path: img.box.path, parent: box.label,
                          message: `${img.box.label} is an inline image in ${box.label}: it sits on the text baseline, so ${box.label} is taller than the image by the font's descender (a few pixels of gap under it). Give ${img.box.label} display: block (or vertical-align: top)`, ...ranges(bs.region) });
                    if (style.$lineWrapper) {
                      // The link placed on its parent's line (lineWrapper): it holds the image alone, placed there.
                      if (children.children.length !== 1 || flow.length !== 1 || flow[0].box.path !== style.$lineWrapper) throw Object.assign(new Error(`${box.label} holds more than its image on its line (generated or out-of-flow content); that line layout is not modeled`), { code: 'U_LAYOUT_INLINE', box, region: children.region });
                      children.children[0] = { ...flow[0], style: ({ ...flow[0].style, $inlineLevel: false, $lineBox: true } as any) };
                      flow[0] = children.children[0];
                    }
                    else if (flow.length === 1 && flow[0].style.$inlineLevel) {
                      const within = { contentInline, region: children.region };
                      let placed: any = lineBox(box, style, flow[0], within);
                      if (!placed.margins && !placed.reason) placed = lineWrapper(box, style, flow[0], children.region, ancestors, within) ?? placed;
                      if (placed.reason) throw Object.assign(new Error(`${flow[0].box.label} is inline-level inside the block container ${box.label}: ${placed.reason}`), { code: 'U_LAYOUT_INLINE', box: flow[0].box, region: children.region });
                      if (placed.margins) {
                        lineBoxes.set(flow[0].box.path, { ...placed.margins, $lineBox: true });
                        if (placed.inner) lineBoxes.set(placed.inner.path, { ...placed.inner.style, $lineBox: true });
                        const index = children.children.indexOf(flow[0]);
                        children.children[index] = { ...flow[0], style: { ...flow[0].style, ...placed.margins, $inlineLevel: false, $lineBox: true } };
                        flow[0] = children.children[index];
                      }
                    }
                    // (One inline-level box alone in the block is laid out on its line: loneInlineLevel, checklist I22.)
                    // So is one inline-level box between block-level siblings (a button after a heading, #166): CSS 2 §9.2.1.1 wraps
                    // it in an anonymous block box of the block's style, where it is alone on its line, laid out the same way
                    // (measured in Chromium, Firefox and WebKit). Text beside it, or another inline-level box, shares the line.
                    for (const child of flow) if (child.style.$inlineLevel) {
                      const at = flow.indexOf(child), alone = !box.text && !flow[at - 1]?.style.$inlineLevel && !flow[at + 1]?.style.$inlineLevel;
                      const why = alone ? loneInlineLevel(box, style, child, children.region, ancestors) : 'its line layout is not modeled';
                      if (why) throw Object.assign(new Error(`${child.box.label} is inline-level inside the block container ${box.label}: ${why} (give it display: block, or make ${box.label} a grid or flex container)`), { code: 'U_LAYOUT_INLINE', box: child.box, region: children.region });
                      // text-align center, right or end: laid out as auto margins on its block-level display (loneInlineLevel
                      // admits it with no horizontal margins), which take the free space and none of it when negative.
                      const align = String(style['text-align']);
                      if (lineAligned.includes(align)) {
                        const index = children.children.indexOf(child);
                        children.children[index] = { ...child, style: ({ ...child.style, 'margin-left': 'auto', 'margin-right': align === 'center' ? 'auto' : '0px', $lineAligned: true } as any) };
                        flow[flow.indexOf(child)] = children.children[index];
                      }
                    }
                    // Grid placement and self-alignment do nothing in block flow: laid out as auto, reported as inert.
                    // (justify-self is not inert: Chromium aligns block-level boxes by it — measured — which is not modeled.)
                    for (const child of flow) if (!['auto', 'normal', 'stretch', 'legacy'].includes(String(child.style['justify-self'] ?? 'auto'))) { alignBrowserDependent(child.box, 'justify-self', child.style['justify-self']); throw Object.assign(new Error(`${child.box.label}: justify-self: ${child.style['justify-self']} aligns a block-level box (CSS Box Alignment), which is not modeled`), { code: 'U_LAYOUT_CSS', box: child.box, region: children.region }); }
                    const inertDefaults: Record<string, any> = { 'grid-column': 'auto', 'grid-row': 'auto', 'align-self': 'auto' };
                    flow.forEach((child: any, k: any) => {
                      const written = Object.keys(inertDefaults).filter(key => child.style.$sources?.[key] && !['auto', 'normal', 'stretch'].includes(String(child.style[key])));
                      if (!written.length) return;
                      if (emit && !layoutWarnings.some(w => w.code === 'W_LAYOUT_DECLARATION_INERT' && w.path === child.box.path))
                        layoutWarnings.push({ code: 'W_LAYOUT_DECLARATION_INERT', severity: 'warning', box: child.box.label, path: child.box.path, properties: written,
                          css: written.map(key => ({ property: key, file: child.style.$sources[key].file, line: child.style.$sources[key].line, selector: child.style.$sources[key].selector })),
                          message: `${child.box.label}: ${written.map(key => `${key}: ${String(child.style[key]).replace(/^area:/, '')}`).join(', ')} ${written.length > 1 ? 'have' : 'has'} no effect (its parent ${box.label} is display: block, not grid or flex)`, ...ranges(children.region) });
                      const index = children.children.indexOf(child);
                      children.children[index] = { ...child, style: { ...child.style, ...Object.fromEntries(written.map(key => [key, inertDefaults[key]])) } };
                      flow[k] = children.children[index];
                    });
                    // Vertical margins collapse between adjacent siblings (the larger one wins; measured): the next
                    // sibling's top margin becomes max(previous bottom, its top) − previous bottom. Collapsing through the
                    // container (no padding or border on that side) or through an empty child is not modeled.
                    // (The margins of a box on a line box of its own stay inside that line box: none collapse.)
                    const mv = (child: StyledBox, side: string) => !child.style.$lineBox && /^\d+(?:\.\d+)?px$/.test(String(child.style[`margin-${side}`])) ? px(child.style[`margin-${side}`]) : zero;
                    // A plain block child (not a formatting root, no padding or border on that side) lets its first
                    // (last) child's top (bottom) margin collapse through it: its own margin becomes the larger of the
                    // two, and it lays that grandchild out without it (collapsedTop / collapsedBottom). The grandchild's
                    // style must be the same across this region.
                    const zeroEdge = (st: any, side: string) => !positiveSpacing(st[`padding-${side}`] === 'ua' ? '0' : st[`padding-${side}`]) && cmp(px(st[`border-${side}`] === 'ua' ? '0' : st[`border-${side}`]), zero) === 0;
                    // (A button lays its content out in a formatting context of its own (HTML "button layout"): never plain.)
                    // (A size container, and a block with an align-content, are formatting contexts too: measured.)
                    const contained = (st: any) => (st['container-type'] ?? 'normal') !== 'normal' || (st['align-content'] ?? 'normal') !== 'normal' || /\b(?:layout|paint|content|strict)\b/.test(String(st.contain ?? 'none'));
                    const raised = (st: any) => !['auto', '0', '0px', 'undefined'].includes(String(st['min-block-size']));
                    const plainBlock = (st: any) => st.display === 'block' && !st.$buttonCentre && !['hidden', 'auto', 'scroll'].includes(String(st['overflow-x'])) && !['hidden', 'auto', 'scroll'].includes(String(st['overflow-y'])) && st.position === 'static' && !contained(st) && (st['content-visibility'] ?? 'visible') === 'visible';
                    // An empty block box (CSS 2.2 §8.3.1): nothing in it, no padding or border, an auto height and no
                    // minimum; not a replaced element or form control, a pseudo-element or a box on a line box.
                    // Only what is known to let its margins collapse together counts: a list item's marker makes a line box, an
                    // aspect-ratio a height, and a box that establishes a formatting context keeps its margins apart.
                    const collapsesThrough = (st: any) => (!st.$listItem || st['list-style-type'] === 'none') && (st['container-type'] ?? 'normal') === 'normal' && (st['align-content'] ?? 'normal') === 'normal' && (st['aspect-ratio'] ?? 'auto') === 'auto' && (st['content-visibility'] ?? 'visible') === 'visible' && (st.contain ?? 'none') === 'none' && (st['column-count'] ?? 'auto') === 'auto' && (st['column-width'] ?? 'auto') === 'auto';
                    const replacedTag = (child: StyledBox) => /^(?:img|input|select|textarea|button|iframe|video|audio|canvas|svg|object|embed|picture|progress|meter|hr|br|wbr|fieldset|details|summary|legend|math)$/i.test(String(child.box.tag ?? ''));
                    const zeroHeight = (st: any) => ['auto', '0', '0px'].includes(String(st['block-size'])) && ['auto', '0', '0px', 'undefined'].includes(String(st['min-block-size']));
                    const emptyBlock = (child: StyledBox) => plainBlock(child.style) && collapsesThrough(child.style) && !child.style.$lineBox && !child.box.pseudo && !child.box.text && !(child.box.children ?? []).length && !(child.box.inline ?? []).length && zeroHeight(child.style) && zeroEdge(child.style, 'top') && zeroEdge(child.style, 'bottom') && !replacedTag(child);
                    // The in-flow children of a box ({ box, style }), or null when one's style varies here.
                    const flowOf = (owner: any, ownerStyle: any, at: any) => {
                      const out = [];
                      for (const g of owner.children ?? []) {
                        let pieces;
                        try { pieces = styles(g, children.region, at, ownerStyle, false); } catch { return null; }
                        const keys = new Set(pieces.map(p => JSON.stringify([p.style.display, p.style.position, p.style['margin-top'], p.style['margin-bottom'], p.style['padding-top'], p.style['padding-bottom'], p.style['border-top'], p.style['border-bottom'], p.style['block-size'], p.style['overflow-x'], p.style['overflow-y'], p.style.contain])));
                        if (keys.size !== 1) return null;
                        const st = pieces[0].style;
                        if (st.display !== 'none' && st.position !== 'absolute') out.push({ box: g, style: st });
                      }
                      return out;
                    };
                    // A block size that is more than zero wherever it applies. A percentage of an auto height is auto, and
                    // anything computed (calc, min, max) or written otherwise may be zero.
                    // (A percentage is of the container's height: more than zero where that is a positive px length.)
                    const positive = (v: any, of: any) => /^(?:\d+(?:\.\d+)?|\.\d+)(?:px|r?em|[sld]?v[hw]|vmin|vmax)$/i.test(String(v)) && parseFloat(String(v)) > 0
                      || (/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(String(v)) && parseFloat(String(v)) > 0 && definiteContent(of));
                    const definiteContent = (of: any) => { const h = String(of?.['block-size']); if (!/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(h)) return false;
                      const edges = of['box-sizing'] === 'border-box' ? ['padding-top', 'padding-bottom', 'border-top', 'border-bottom'].map(k => of[k] === 'ua' ? zero : px(of[k])).reduce(add, zero) : zero;
                      return cmp(px(h), edges) > 0; };
                    const mayBeZero = (st: any, of: any) => !positive(st['block-size'], of) && !positive(st['min-block-size'], of);
                    // A box whose only in-flow content is empty boxes (or nothing: every child display: none, or out of
                    // flow) is empty too: its margins collapse with its children's and through it (CSS 2.2 §8.3.1). Not
                    // modeled: true where that may be so, in any of its children's styles here. Relative and sticky boxes
                    // collapse like static ones; a display: contents child is looked through.
                    const hollow = (child: StyledBox, at: any, of: any, depth = 0): boolean => {
                      const st = child.style;
                      if (depth > 16 || replacedTag(child) || child.box.pseudo || child.box.text || (child.box.inline ?? []).length || st.$lineBox) return false;
                      if (st.display !== 'contents' && (!(st.display === 'block' || (st.display === 'list-item' && st['list-style-type'] === 'none')) || [st['overflow-x'], st['overflow-y']].some(o => ['hidden', 'auto', 'scroll', 'clip'].includes(String(o))) || !['static', 'relative', 'sticky'].includes(String(st.position)) || !collapsesThrough(st) || !mayBeZero(st, of) || !zeroEdge(st, 'top') || !zeroEdge(st, 'bottom'))) return false;
                      const inner = [...at, { box: child.box, style: st, inline: null, block: null, type: st['container-type'], names: [] }];
                      return (child.box.children ?? []).every((g: Box) => {
                        let pieces;
                        try { pieces = styles(g, children.region, inner, st, false); } catch { return true; }
                        return pieces.some(piece => piece.style.display === 'none' || ['absolute', 'fixed'].includes(String(piece.style.position)) || hollow({ box: g, style: piece.style }, inner, st.display === 'contents' ? of : st, depth + 1));
                      });
                    };
                    flow.forEach((child: StyledBox, k: any) => {
                      if (!plainBlock(child.style) || child.box.text || !(child.box.children ?? []).length) return;
                      const childAncestors = [...ancestors, { box: child.box, style: child.style, inline: null, block: null, type: child.style['container-type'], names: [] }];
                      const gm = (st: any, side: string) => /^\d+(?:\.\d+)?px$/.test(String(st[`margin-${side}`])) ? px(st[`margin-${side}`]) : zero;
                      // The margin that collapses out of a box on one side: its own and, through every plain block with
                      // no padding or border there (and an auto height, for the bottom), its first (last) child's
                      // (measured: several levels deep). null when that is not known.
                      const outward = (owner: any, st: any, at: any, side: string, depth: number): Rational | null => {
                        const own = gm(st, side);
                        if (depth > 16 || !plainBlock(st) || owner.text || !(owner.children ?? []).length || !zeroEdge(st, side) || (side === 'bottom' && (st['block-size'] !== 'auto' || String(st['max-block-size'] ?? 'none') !== 'none'))) return own;
                        const inner = [...at, { box: owner, style: st, inline: null, block: null, type: st['container-type'], names: [] }];
                        const kids = flowOf(owner, st, inner);
                        if (!kids) return null;
                        if (!kids.length || kids.some(k => k.style.$inlineLevel || /inline|contents|table/.test(String(k.style.display)))) return own;
                        const edge = side === 'top' ? kids[0] : kids.at(-1);
                        // An empty first (last) child lets its own and its next sibling's margins through as well: not followed.
                        if (emptyBlock(edge!)) return null;
                        const theirs: Rational | null = outward(edge!.box, edge!.style, inner, side, depth + 1);
                        // (Through a minimum height only where the content is taller: not known here.)
                        if (theirs === null || (side === 'bottom' && raised(st) && cmp(theirs, zero) > 0)) return null;
                        return cmp(theirs, own) > 0 ? theirs : own;
                      };
                      const updates: Record<string, any> = {};
                      const grand = flowOf(child.box, child.style, childAncestors);
                      if (!grand || grand.some(g => g.style.$inlineLevel || /inline|contents|table/.test(String(g.style.display)))) return;
                      const childOf = [...childAncestors];
                      for (const side of ['top', 'bottom']) {
                        // (A max-height may clamp the box, and where it does WebKit still collapses the margin through it while
                        // Chromium and Firefox do not: not moved out here, so the box's own layout leaves it Unknown.)
                        if (!grand.length || !zeroEdge(child.style, side) || (side === 'bottom' && (child.style['block-size'] !== 'auto' || String(child.style['max-block-size'] ?? 'none') !== 'none'))) continue;
                        const edge = side === 'top' ? grand[0] : grand.at(-1);
                        const theirs = outward(edge!.box, edge!.style, childOf, side, 1);
                        if (theirs === null || (side === 'bottom' && raised(child.style) && cmp(theirs, zero) > 0)) return;
                        if (cmp(theirs, zero) <= 0) continue;
                        // F73: the grandchild's margin goes out through the child, so with a background on the child the space
                        // shows above (below) the background, not inside it (CSS 2.2 §8.3.1; measured in three browsers).
                        if (!['transparent', 'rgba(0,0,0,0)', 'ua', undefined, 'none'].includes(String(child.style['background-color'])) && !child.box.pseudo && !layoutWarnings.some(w => w.code === 'W_LAYOUT_MARGIN_COLLAPSE_THROUGH' && w.path === child.box.path && w.side === side))
                          layoutWarnings.push({ code: 'W_LAYOUT_MARGIN_COLLAPSE_THROUGH', severity: 'warning', box: child.box.label, path: child.box.path, side,
                            message: `${child.box.label}: the margin-${side} of ${edge!.box.label} (${number(theirs)}px) collapses through it — it has no padding-${side} or border-${side} — so the space shows ${side === 'top' ? 'above' : 'below'} ${child.box.label}'s background, not inside it. Give ${child.box.label} a padding-${side} (or display: flow-root), or use padding on ${edge!.box.label}` });
                        const total = cmp(theirs, mv(child, side)) > 0 ? theirs : mv(child, side);
                        updates[`margin-${side}`] = cmp(total, zero) === 0 ? '0' : `${lengthText(total)}px`; updates[side === 'top' ? '$collapsedTop' : '$collapsedBottom'] = true;
                      }
                      if (!Object.keys(updates).length) return;
                      const index = children.children.indexOf(child);
                      children.children[index] = { ...child, style: { ...child.style, ...updates } };
                      flow[k] = children.children[index];
                    });
                    // This container's own first/last child margins already moved out by its parent.
                    if (available.collapsedTop && flow.length) { const index = children.children.indexOf(flow[0]); children.children[index] = { ...flow[0], style: { ...flow[0].style, 'margin-top': '0' } }; flow[0] = children.children[index]; }
                    if (available.collapsedBottom && flow.length) { const index = children.children.indexOf(flow.at(-1)!); children.children[index] = { ...flow.at(-1), style: { ...flow.at(-1)!.style, 'margin-bottom': '0' } } as any; flow[flow.length - 1] = children.children[index]; }
                    if (flow.some((child: StyledBox) => cmp(add(mv(child, 'top'), mv(child, 'bottom')), zero) > 0)) {
                      const edge = (side: string) => positiveSpacing(style[`padding-${side}`] === 'ua' ? '0' : style[`padding-${side}`]) || cmp(px(style[`border-${side}`] === 'ua' ? '0' : style[`border-${side}`]), zero) > 0;
                      const unknownCollapse = (why: string) => { throw Object.assign(new Error(`${box.label}: ${why}; that margin collapsing is not modeled`), { code: 'U_LAYOUT_CSS', box, region: children.region }); };
                      // A container that establishes a formatting context (a grid or flex item, overflow hidden/auto/
                      // scroll, absolute, contain: layout or paint) keeps its children's margins inside it (measured): nothing collapses through.
                      const parentStyle = parents.at(-1)?.style;
                      // (The root element always establishes one.)
                      const formattingRoot = (!parents.length && box.documentRoot) || Boolean(style.$buttonCentre) || (parentStyle && ['grid', 'flex', 'inline-grid', 'inline-flex'].includes(parentStyle.display) && !parentStyle.$blockFlow) || ['hidden', 'auto', 'scroll'].includes(String(style['overflow-x'])) || ['hidden', 'auto', 'scroll'].includes(String(style['overflow-y'])) || style.position === 'absolute' || contained({ ...style, 'align-content': style.$alignContent });
                      // An empty block (CSS 2.2 §8.3.1: no content, no padding or border, auto height, zero min-height) lets its
                      // top and bottom margins collapse together and with its neighbours': the margins between the last
                      // box with content before it and the next one after it make one, the largest. The empty box's top
                      // sits where it would with a bottom border (its top margin collapsed with the ones before it only).
                      // A run of empty boxes at the container's start (end) with no padding or border there collapses
                      // through the container too: not modeled.
                      const leading = flow.findIndex((child: StyledBox) => !emptyBlock(child)), trailing = flow.findLastIndex((child: StyledBox) => !emptyBlock(child));
                      const run = (from: number, to: number) => flow.slice(from, to).some((child: StyledBox) => cmp(add(mv(child, 'top'), mv(child, 'bottom')), zero) > 0);
                      if (flow.length && !edge('top') && !formattingRoot && (run(0, leading < 0 ? flow.length : leading) || (leading >= 0 && cmp(mv(flow[leading], 'top'), zero) > 0))) unknownCollapse(`the top margin of ${flow[Math.max(leading, 0)].box.label} collapses through its container (no padding or border on top)`);
                      if (flow.length && !edge('bottom') && style['block-size'] === 'auto' && !formattingRoot && (run(trailing + 1, flow.length) || (trailing >= 0 && cmp(mv(flow[trailing], 'bottom'), zero) > 0))) unknownCollapse(`the bottom margin of ${flow[trailing < 0 ? flow.length - 1 : trailing].box.label} collapses through its container (no padding or border below, auto height)`);
                      // A box with nothing in it that is not an empty block may still be one the analysis cannot tell apart
                      // (a pseudo-element, a replaced element, a box with a minimum height): Unknown. One with a border or
                      // padding on either side, or one that establishes a formatting context, never collapses through
                      // (measured): laid out as any box with content, at its own height.
                      const keepsApart = (child: StyledBox) => !zeroEdge(child.style, 'top') || !zeroEdge(child.style, 'bottom') || Boolean(child.style.$buttonCentre) || ['flex', 'grid', 'flow-root'].includes(String(child.style.display)) || ['hidden', 'auto', 'scroll', 'clip'].includes(String(child.style['overflow-x'])) || ['hidden', 'auto', 'scroll', 'clip'].includes(String(child.style['overflow-y']));
                      // A button with no content keeps margins apart in Chromium and Firefox, but WebKit lets its own and its
                      // neighbours' margins collapse through it (measured: 10px and 15px margins after a 5px box put the next
                      // box at 30 in Chromium and Firefox, 20 in WebKit; also with height: 0, a width, list-item): Unknown
                      // except in the Chromium and Firefox profiles.
                      if (!['chromium', 'firefox'].includes(uaEngine)) for (const child of flow) if (child.style.$buttonCentre && !child.box.pseudo && !(child.box.children ?? []).length && !child.box.text && !(child.box.inline ?? []).length)
                        unknownCollapse(`${child.box.label} is a button with no content, which WebKit lets the margins around it collapse through (Chromium and Firefox do not)`);
                      for (const child of flow) if (cmp(add(mv(child, 'top'), mv(child, 'bottom')), zero) > 0 && !(child.box.children ?? []).length && !child.box.text && !emptyBlock(child) && !keepsApart(child) && mayBeZero(child.style, style) || ((child.box.children ?? []).length && hollow(child, ancestors, style)))
                        unknownCollapse(`${child.box.label} may be empty, so its own margins would collapse together`);
                      // group: the margins collapsing since the last box with content (its bottom margin included);
                      // spent: how much of them is already laid out below that box's border edge.
                      let group = zero, spent = zero;
                      const at = (child: StyledBox, side: string, value: Rational) => { const index = children.children.indexOf(child); children.children[index] = { ...child, style: { ...child.style, [`margin-${side}`]: cmp(value, zero) === 0 ? '0' : `${lengthText(value)}px` } }; return children.children[index]; };
                      for (let i = 0; i < flow.length; i++) {
                        const top = mv(flow[i], 'top'), bottom = mv(flow[i], 'bottom'), need = cmp(top, group) > 0 ? top : group;
                        flow[i] = at(flow[i], 'top', sub(need, spent));
                        if (emptyBlock(flow[i])) { flow[i] = at(flow[i], 'bottom', zero); spent = need; group = cmp(bottom, need) > 0 ? bottom : need; }
                        else { group = bottom; spent = bottom; }
                      }
                      // Empty boxes at the end: what they still collapse goes below the last of them, inside the container.
                      if (flow.length && emptyBlock(flow.at(-1)!) && cmp(group, spent) > 0) flow[flow.length - 1] = at(flow.at(-1)!, 'bottom', sub(group, spent));
                    }
                  }
                  if (plan.fitItems !== undefined) {
                    const flow = children.children.filter((child: any) => child.style.position !== 'absolute');
                    if (flow.length !== plan.fitItems || flow.some((child: any) => child.style['grid-column'] !== 'auto' || child.style['grid-row'] !== 'auto'))
                      throw Object.assign(new Error('repeat(auto-fit, …) is modeled only when every child is an auto-placed, single-cell item that renders'), { code: 'U_LAYOUT_CSS', region: children.region });
                  }
                  let placed;
                  // A grid-area name the parent's grid-template-areas does not define: a typo or a stale name. Chromium
                  // puts the item on implicit lines (outside the subset); the warning names it.
                  const areas = parseAreas(style['grid-template-areas']);
                  for (const child of children.children) for (const key of ['grid-row', 'grid-column']) {
                    const raw = String(child.style[key]), name = raw.startsWith('area:') ? raw.slice(5) : /^-?[A-Za-z_][\w-]*$/.test(raw) && !['auto', 'span'].includes(raw) ? raw : null;
                    if (name && !areas.areas.has(name) && !layoutWarnings.some(w => w.code === 'W_LAYOUT_GRID_AREA_UNKNOWN' && w.path === child.box.path))
                      layoutWarnings.push({ code: 'W_LAYOUT_GRID_AREA_UNKNOWN', severity: 'warning', box: child.box.label, path: child.box.path, area: name, parent: box.label,
                        message: `${child.box.label} is placed in the grid area ${name}, but ${box.label}'s grid-template-areas ${areas.areas.size ? `defines only ${[...areas.areas.keys()].join(', ')}` : 'defines none'}: the browser puts it on new implicit tracks after the explicit grid`, ...ranges(children.region) });
                  }
                  try { placed = place<Box>(children.children.filter((child: any)=>child.style.position!=='absolute'), columns.length, { subgridColumns: Boolean(sharedColumns), rows: inheritedAxes.block?.values.length, areas, dense: /dense/.test(String(style['grid-auto-flow'])), columnFlow: /^column/.test(String(style['grid-auto-flow'])), explicitRows: (() => { const v = String(style['grid-template-rows'] ?? 'none'); if (v === 'none' || v === 'subgrid' || /auto-(?:fill|fit)/.test(v)) return undefined; try { return expandTracks(v).length || undefined; } catch { return undefined; } })() }).map(item => ({ ...item, inherited: children.children.find((child: any) => child.box === item.box)!.inherited })); }
                  catch (error: any) { error.region = children.region; throw error; }
                  const areaInline = (item: any) => trackArea(cs.values, columnGap, item.start, item.span);
                  // A grid item's px margins: the item is laid out in its area less them, offset by the start margins, and
                  // its margin box (block size plus margins) sizes auto rows. rtl with unequal inline margins and margins on
                  // subgrid items are not modeled.
                  // (In block flow a negative inline margin is modeled too, checklist I25; solve rejects the cases it is not.)
                  const marginOf = (item: any, side: string) => (side === 'left' || side === 'right' ? /^-?\d+(?:\.\d+)?px$/ : /^\d+(?:\.\d+)?px$/).test(String(item.style[`margin-${side}`])) ? (String(item.style[`margin-${side}`]).startsWith('-') ? q(String(item.style[`margin-${side}`]).slice(0, -2)) : px(item.style[`margin-${side}`])) : zero;
                  const marginInline = (item: any) => add(marginOf(item, 'left'), marginOf(item, 'right')), marginBlock = (item: any) => add(marginOf(item, 'top'), marginOf(item, 'bottom'));
                  for (const item of placed) if (['left', 'right', 'top', 'bottom'].some(side => cmp(marginOf(item, side), zero) !== 0)) {
                    if (item.style['grid-template-columns'] === 'subgrid' || item.style['grid-template-rows'] === 'subgrid') throw Object.assign(new Error(`${item.box.label}: margins on a subgrid are not modeled`), { code: 'U_LAYOUT_SUBGRID', box: item.box });
                    if (style.direction === 'rtl' && cmp(marginOf(item, 'left'), marginOf(item, 'right')) !== 0) throw Object.assign(new Error(`${item.box.label}: unequal inline margins in rtl are not modeled`), { code: 'U_LAYOUT_CSS', box: item.box });
                  }
                  const itemInline = (item: any) => diff(areaInline(item), scalar(marginInline(item)));
                  // Inline auto margins of a grid item with an explicit width take the free space of its area (both: half
                  // each), and none of it when it is negative (start-aligned; measured). With an auto width the item
                  // would shrink to fit its content: Unknown.
                  const autoMargins = (item: any) => ['margin-left', 'margin-right'].some(key => item.style[key] === 'auto');
                  const mathWidth = (w: string) => /^(?:calc|min|max|clamp)\(.*\)$/.test(w);
                  // A negative px inline margin on a grid item (a panel pulled into the grid's padding): with an auto width
                  // stretched in its area (justify-self normal or stretch, no min- or max-width) the item is its area less
                  // both margins, offset by its start margin (measured in Chromium, Firefox and WebKit,
                  // e2e/layout-grid-cyclic-percentage.spec.mjs). Aligned, sized or replaced items, rtl and a
                  // table's caption stay Unknown.
                  if (!style.$blockFlow) for (const item of placed) if (cmp(marginOf(item, 'left'), zero) < 0 || cmp(marginOf(item, 'right'), zero) < 0) {
                    const st = item.style, own = String(st['justify-self'] ?? 'auto'), justify = ['auto', 'normal'].includes(own) ? String(style['justify-items'] ?? 'normal') : own;
                    if (String(st['inline-size']) !== 'auto' || !['normal', 'stretch'].includes(justify) || autoMargins(item) || st['max-inline-size'] !== 'none' || !['auto', '0', '0px'].includes(String(st['min-inline-size']))
                      || (st['aspect-ratio'] ?? 'auto') !== 'auto' || negativeMarginReplaced.has(item.box.tag) || (item.box.tag === 'button' && !['flex', 'grid'].includes(st.display)) || item.box.pseudo || style.direction === 'rtl' || box.tag === 'table')
                      throw Object.assign(new Error(`${item.box.label}: a negative inline margin on a grid item is modeled only with an auto width stretched in its area (justify-self normal or stretch, no min- or max-width; ltr)`), { code: 'U_LAYOUT_CSS', box: item.box });
                  }
                  // In block flow an auto width fills the area, max-inline-size caps it, and the auto margins center it.
                  // (A block button with an auto width is shrink-to-fit there (solve lays it out as fit-content): its
                  // auto margins take the room its fit-content width leaves, below.)
                  const buttonFit = (item: any) => style.$blockFlow && buttonLikeBox(item.box) && !item.box.pseudo && !item.style.$inlineLevel && item.style.display === 'block' && String(item.style['inline-size']) === 'auto' && ['static', 'relative'].includes(item.style.position);
                  const blockFill = (item: any) => style.$blockFlow && !item.style.$inlineLevel && !buttonFit(item) && String(item.style['inline-size']) === 'auto' && /^(?:none|\d+(?:\.\d+)?px)$/.test(String(item.style['max-inline-size']));
                  // An intrinsic width keyword on a block in block flow (sized by the box itself, see "An intrinsic width
                  // keyword" above): its auto margins take the free space left of its used width — max-content for
                  // fit-content and max-content, min-content for min-content — and none of it when that is negative (the box
                  // overflows at the end). The other margin must be 0 or auto: with a px margin there, WebKit differs once the
                  // box overflows (measured: margin-left: auto, margin-right: 10px in a 79px container is at -9 in WebKit, 0
                  // in Chromium and Firefox). ltr only. (Measured in Chromium, Firefox and WebKit, also with content-box.)
                  const intrinsicAuto = (item: any) => {
                    const st = item.style;
                    // (An inline-level box alone on its line, aligned by text-align, is shrink-to-fit: fit-content.)
                    const keyword = (st.$lineAligned || buttonFit(item)) && String(st['inline-size']) === 'auto' ? 'fit-content' : String(st['inline-size']);
                    return style.$blockFlow && ['fit-content', 'min-content', 'max-content'].includes(keyword) && !item.box.pseudo && (st.display === 'block' || st.$lineAligned)
                      && ['static', 'relative'].includes(st.position) && ['block', 'flow-root'].includes(String(ancestors.at(-1)?.style.display)) && ['auto', '0', '0px'].includes(String(st['min-inline-size']))
                      && String(st['max-inline-size'] ?? 'none') === 'none' && !['inline-size', 'size'].includes(String(st['container-type'])) && ['left', 'right'].every(side => ['auto', '0', '0px'].includes(String(st[`margin-${side}`]))) && style.direction !== 'rtl';
                  };
                  // An auto width with an inline auto margin outside block flow is shrink-to-fit in its area: fit-content
                  // min(max-content, max(min-content, area)), then a px max-width, then a px min-width (min wins). The auto
                  // margins take the room left of that width, and none of it when that is negative: the item starts at the
                  // area's start (measured in Chromium, Firefox and WebKit, e2e/layout-grid-auto-margins.spec.mjs).
                  // rtl, other bounds, an aspect-ratio, replaced elements and buttons stay Unknown.
                  const shrinkAuto = (item: any) => {
                    const st = item.style, bound = (v: any) => ['auto', 'none', '0', '0px'].includes(String(v ?? 'none')) || /^\d+(?:\.\d+)?px$/.test(String(v));
                    return !style.$blockFlow && autoMargins(item) && String(st['inline-size']) === 'auto' && style.direction !== 'rtl' && (st['aspect-ratio'] ?? 'auto') === 'auto'
                      && bound(st['min-inline-size']) && bound(st['max-inline-size']) && !item.box.pseudo && !negativeMarginReplaced.has(item.box.tag) && item.box.tag !== 'button'
                      && !['grid-template-columns', 'grid-template-rows'].some(key => st[key] === 'subgrid');
                  };
                  const shrunk = (item: any, region: Region) => {
                    const st = item.style, pxOf = (v: string) => ['ua', undefined, '0', '0px'].includes(v) ? zero : /^\d+(?:\.\d+)?px$/.test(String(v)) ? px(v) : null;
                    const sideEdges = ['left', 'right'].flatMap(side => [pxOf(st[`padding-${side}`]), pxOf(st[`border-${side}`])]);
                    if (sideEdges.includes(null)) throw Object.assign(new Error(`${item.box.label}: auto margins on a shrink-to-fit grid item with padding or border that is not px are not modeled`), { code: 'U_LAYOUT_CSS', box: item.box });
                    const edgesInline = sideEdges.reduce(add as any, zero);
                    // A px bound as a border-box width (never below the padding and border), or null.
                    const bound = (key: string) => {
                      const v = String(st[key] ?? 'none');
                      if (['auto', 'none'].includes(v)) return null;
                      const b = ['0', '0px'].includes(v) ? zero : px(v), outer = st['box-sizing'] === 'content-box' ? add(b, edgesInline!) : b;
                      return cmp(outer, edgesInline!) < 0 ? edgesInline : outer;
                    };
                    const atMost = bound('max-inline-size'), atLeast = bound('min-inline-size');
                    const sizes = frAutoMinimums(item.box, st, region, ancestors, true, 'shrink-to-fit');
                    const lo = sizes.min, hi = cmp(sizes.max, sizes.min) > 0 ? sizes.max : sizes.min;
                    const area = itemInline(item), share = st['margin-left'] === 'auto' ? (st['margin-right'] === 'auto' ? div(one, q(2)) : one) : zero;
                    let pieces = [];
                    const wide = partition(region, diff(area, scalar(hi!)), '>=');
                    for (const r of wide.yes) pieces.push({ region: r, value: scalar(hi!) });
                    for (const r of wide.no) { const mid = partition(r, diff(area, scalar(lo!)), '>='); for (const m of mid.yes) pieces.push({ region: m, value: area }); for (const m of mid.no) pieces.push({ region: m, value: scalar(lo!) }); }
                    if (atMost) pieces = pieces.flatMap(p => minimumOf(p.region, p.value, scalar(atMost)));
                    if (atLeast) pieces = pieces.flatMap(p => maximum(p.region, p.value, scalar(atLeast)));
                    return pieces.flatMap(p => {
                      const free = diff(area, p.value), split = partition(p.region, free, '>=');
                      return [...split.yes.map(r => ({ region: r, offset: times(free, share), inline: p.value, share })), ...split.no.map(r => ({ region: r, offset: scalar(0), inline: p.value, share: zero }))];
                    });
                  };
                  for (const item of placed) if (autoMargins(item) && !blockFill(item) && !intrinsicAuto(item) && !shrinkAuto(item)) {
                    const w = String(item.style['inline-size']);
                    if (!(/^\d+(?:\.\d+)?(?:px|%)$/.test(w) || mathWidth(w)) || (item.style['box-sizing'] === 'content-box' && ['left', 'right'].some(side => !/^(?:0|\d+(?:\.\d+)?px)$/.test(String(item.style[`padding-${side}`])) || !/^(?:0|ua|\d+(?:\.\d+)?px)$/.test(String(item.style[`border-${side}`])))) || style.direction === 'rtl')
                      throw Object.assign(new Error(`${item.box.label}: auto margins on a grid item are modeled only with a px or % width (ltr); with an auto width it shrinks to fit its content`), { code: 'U_LAYOUT_CSS', box: item.box });
                  }
                  // justify-self (or the grid's justify-items) start, center or end: the item keeps its own width and moves by
                  // that share of its area's free space, also when it is negative (Chromium aligns grid items unsafely:
                  // measured −90px for a 300px item at end in a 200px area). Its own width is a px width, or with an auto
                  // width a text leaf's fit-content width min(max-content, max(min-content, area)), capped by a px
                  // max-width. Anything else stays Unknown (finish).
                  const justifyShare = (item: any) => {
                    const own = String(item.style['justify-self'] ?? 'auto'), v = ['auto', 'normal'].includes(own) ? String(style['justify-items'] ?? 'normal') : own;
                    if (['start', 'flex-start', 'self-start'].includes(v) || (v === 'left' && style.direction !== 'rtl')) return zero;
                    if (v === 'center') return div(one, q(2));
                    if (['end', 'flex-end', 'self-end'].includes(v) || (v === 'right' && style.direction !== 'rtl')) return one;
                    return null;
                  };
                  const justified = (item: any, region: Region) => {
                    if (shrinkAuto(item)) return shrunk(item, region);
                    const share = justifyShare(item);
                    if (share === null || style.$blockFlow || autoMargins(item) || style.direction === 'rtl') return null;
                    const st = item.style, pxOf = (v: string) => ['0', '0px'].includes(String(v)) ? zero : /^\d+(?:\.\d+)?px$/.test(String(v)) ? px(v) : null;
                    const sideEdges = ['left', 'right'].flatMap(side => [pxOf(st[`padding-${side}`]), pxOf(st[`border-${side}`])]);
                    if (sideEdges.includes(null)) return null;
                    const edgesInline = sideEdges.reduce(add as any, zero), area = itemInline(item);
                    const place = (r: Region, w: Expression) => ({ region: r, offset: times(diff(area, w), share), inline: w, share });
                    if (/^\d+(?:\.\d+)?px$/.test(String(st['inline-size']))) {
                      // The used width is the width clamped by max-width, then min-width (min wins), all px; a bound in
                      // another unit stays Unknown (found by the safe-subset fuzzer: a 20px item with max-width: 10px at
                      // end was placed 10px early, at the unclamped width).
                      const minW = String(st['min-inline-size'] ?? 'auto'), maxW = String(st['max-inline-size'] ?? 'none');
                      if (!(minW === 'auto' || pxOf(minW)) || !(maxW === 'none' || pxOf(maxW))) return null;
                      let used: any = px(st['inline-size']);
                      if (maxW !== 'none' && cmp(pxOf(maxW)!, used) < 0) used = pxOf(maxW);
                      if (minW !== 'auto' && cmp(pxOf(minW)!, used) > 0) used = pxOf(minW);
                      const w = scalar(st['box-sizing'] === 'content-box' ? add(used, edgesInline!) : (cmp(edgesInline!, used) > 0 ? edgesInline : used));
                      return [place(region, w)];
                    }
                    const c = item.box.contract;
                    if (String(st['inline-size']) !== 'auto' || !item.box.text || (item.box.children ?? []).length || c?.minInlineSize === undefined || c?.maxInlineSize === undefined) return null;
                    const maxW = String(st['max-inline-size']) === 'none' ? null : pxOf(st['max-inline-size']);
                    if (maxW === null && String(st['max-inline-size']) !== 'none') return null;
                    intrinsicRead(item.box);
                    let lo = add(q(String(c.minInlineSize)), edgesInline!);
                    let hi = add(q(String(c.maxInlineSize)), edgesInline!);
                    // max-width caps the fit-content width, its min-content end too (measured: a 260px max-width bubble
                    // with a 339px URL at justify-self: end is 260px wide at the end of its area; the URL overflows it).
                    if (maxW !== null) { const cap = st['box-sizing'] === 'content-box' ? add(maxW, edgesInline!) : maxW; if (cmp(cap, hi) < 0) hi = cap; if (cmp(cap, lo) < 0) lo = cap; }
                    const out = [];
                    const wide = partition(region, diff(area, scalar(hi)), '>=');
                    for (const r of wide.yes) out.push(place(r, scalar(hi)));
                    for (const r of wide.no) { const mid = partition(r, diff(area, scalar(lo)), '>='); for (const m of mid.yes) out.push(place(m, area)); for (const m of mid.no) out.push(place(m, scalar(lo))); }
                    return out;
                  };
                  const autoOffsets = (item: any, region: Region) => {
                    const aligned = justified(item, region);
                    if (aligned) return aligned.map(a => ({ ...a, justified: true }));
                    if (!autoMargins(item)) return [{ region, offset: scalar(0) }];
                    if (blockFill(item)) {
                      const max = String(item.style['max-inline-size']);
                      if (max === 'none') return [{ region, offset: scalar(0) }];
                      const free = diff(itemInline(item), scalar(px(max))), share = item.style['margin-left'] === 'auto' ? (item.style['margin-right'] === 'auto' ? div(one, q(2)) : one) : zero;
                      const split = partition(region, free, '>=');
                      return [...split.yes.map(r => ({ region: r, offset: times(free, share) })), ...split.no.map(r => ({ region: r, offset: scalar(0) }))];
                    }
                    if (intrinsicAuto(item)) {
                      const sizes = frAutoMinimums(item.box, item.style, region, ancestors, true);
                      const used = item.style['inline-size'] === 'min-content' ? sizes.min : cmp(sizes.max, sizes.min) > 0 ? sizes.max : sizes.min;
                      const free = diff(itemInline(item), scalar(used!)), share = item.style['margin-left'] === 'auto' ? (item.style['margin-right'] === 'auto' ? div(one, q(2)) : one) : zero;
                      const split = partition(region, free, '>=');
                      return [...split.yes.map(r => ({ region: r, offset: times(free, share) })), ...split.no.map(r => ({ region: r, offset: scalar(0) }))];
                    }
                    const w = String(item.style['inline-size']), area = itemInline(item);
                    // (A math width, min(100% - 2 * 24px, 1160px): its pieces over the area, each one affine.)
                    let outers = mathWidth(w) ? lengthPieces(w, areaInline(item), region, item.style) : [{ region, value: w.endsWith('%') ? times(areaInline(item), div(q(w.slice(0, -1)), q(100))) : scalar(px(w)) }];
                    // The used width is the width clamped by max-width, then min-width, piece by piece (measured: width:
                    // 300px with min-width: 350px and margin-left: auto ends at the right edge 350px wide; width: 100% with
                    // max-width: 300px and margin-inline: auto in Chromium, Firefox and WebKit). px bounds (border-box) only.
                    const minW = String(item.style['min-inline-size'] ?? 'auto'), maxW = String(item.style['max-inline-size'] ?? 'none');
                    if (!['auto', '0', '0px'].includes(minW) || maxW !== 'none') {
                      if (![minW, maxW].every(v => ['auto', '0', '0px', 'none'].includes(v) || /^\d+(?:\.\d+)?px$/.test(v)) || item.style['box-sizing'] === 'content-box') throw Object.assign(new Error(`${item.box.label}: auto margins with a min-width or max-width are modeled for px bounds (border-box) only`), { code: 'U_LAYOUT_CSS', box: item.box });
                      if (/px$/.test(maxW)) outers = outers.flatMap((piece: any) => minimumOf(piece.region, piece.value, scalar(px(maxW))));
                      if (/px$/.test(minW)) outers = outers.flatMap((piece: any) => maximum(piece.region, piece.value, scalar(px(minW))));
                    }
                    const extra = item.style['box-sizing'] === 'content-box' ? ['left', 'right'].flatMap(side => [item.style[`padding-${side}`], item.style[`border-${side}`]]).filter(v => v && !['0', 'ua'].includes(String(v))).reduce((acc, v) => add(acc, px(v)), zero) : zero;
                    const share = item.style['margin-left'] === 'auto' ? (item.style['margin-right'] === 'auto' ? div(one, q(2)) : one) : zero;
                    // A border box is never narrower than its padding and border: where the width is, the used width is
                    // the edges (found by the safe-subset fuzzer: 2px + 2px borders centred in 100px is at 48, not 49).
                    const edgesOf = (side: any) => [item.style[`padding-${side}`], item.style[`border-${side}`]].filter(v => v && !['0', '0px', 'ua'].includes(String(v)));
                    const own = item.style['box-sizing'] === 'content-box' ? [] : ['left', 'right'].flatMap(edgesOf);
                    if (own.some(v => !/^\d+(?:\.\d+)?px$/.test(String(v)))) throw Object.assign(new Error(`${item.box.label}: auto margins with padding or border that is not px are not modeled`), { code: 'U_LAYOUT_CSS', box: item.box });
                    const edgesInline = own.reduce((acc, v) => add(acc, px(v)), zero);
                    const widths = outers.flatMap(({ region, value }: any) => cmp(edgesInline, zero) > 0 ? (({ yes, no }) => [...yes.map(r => [r, value]), ...no.map(r => [r, scalar(edgesInline)])])(partition(region, diff(value, scalar(edgesInline)), '>=')) : [[region, value]]);
                    return widths.flatMap(([at, used]: any) => {
                      const free = diff(area, sum(used, scalar(extra)));
                      const split = partition(at, free, '>=');
                      return [...split.yes.map(r => ({ region: r, offset: times(free, share) })), ...split.no.map(r => ({ region: r, offset: scalar(0) }))];
                    });
                  };
                  const childColumns = (item: any) => trackSlice(cs.values, columnGap, box, item.start, item.span);
                  // Block-axis self-alignment (align-self, or the grid's align-items): an item that is not stretched keeps its
                  // own height and is offset in its area by that share of the free space (CSS Box Alignment §6.1).
                  // (A stretched item of auto height is definite, checklist D2: its children's percentage heights resolve
                  // against it — measured in Chromium, Firefox and WebKit; aligned otherwise, they compute to auto.)
                  const gridAlign = (item: any) => { if (style.$blockFlow) return {}; const a = crossAlignment(style['align-items'], item.style['align-self']); return a === 'stretch' ? (item.style['block-size'] === 'auto' ? { definiteBlock: true } : {}) : { alignBlock: a }; };
                  if (!block) {
                    let endings = [children.region];
                    for (const item of placed) endings = bounded(endings.flatMap(r => solve(item.box, { inline: itemInline(item), percentInline: areaInline(item), tracks: { inline: childColumns(item) }, gridItem: true, ...(style.$blockFlow && blockFlowPercent ? { percentBlock: blockFlowPercent } : {}), ...(style.$blockFlow ? { blockFlowChild: true, ...(item.style.$collapsedTop ? { collapsedTop: true } : {}), ...(item.style.$collapsedBottom ? { collapsedBottom: true } : {}) } : {}), autoMargins: autoMargins(item), marginEnd: { inline: marginOf(item, 'right'), block: marginOf(item, 'bottom') }, fitInline: (box.contract?.overflow ?? 'fit') === 'fit' }, r, ancestors, item.inherited ?? style, emit).map((result: any) => result.region)));
                    for (const r of endings) results.push(finish(box, style, r, inline, contentInline, null, null, available, parents, emit));
                    continue;
                  }
                  const rowCount = placed.length ? Math.max(...placed.map(item => item.row + item.rowSpan)) : 0;
                  const sharedRows = inheritedAxes.block;
                  let rows = sharedRows ? sharedRows.values.map((value: any) => ({ definite: value })) : style['grid-template-rows'] === 'none' ? [] : tracks(style['grid-template-rows'], true);
                  const explicitRowCount = rows.length;
                  const implicit = sharedRows ? [] : tracks(style['grid-auto-rows'], true);
                  while (rows.length < rowCount) rows.push(implicit[(rows.length - explicitRowCount) % implicit.length]);
                  if (rows.length > 2048) throw new Error('Grid row limit exceeded');
                  const rowGap = gapSize(style['row-gap'], sharedRows), gaps = times(rowGap, q(Math.max(0, rows.length - 1)));
                  for (const item of placed) if (rows.slice(item.row, item.row + item.rowSpan).some((row: Row) => row.auto || (!knownBlock && row.weight)) &&
                    (item.rowSpan > 1 || item.style['grid-template-rows'] === 'subgrid')) {
                    throw subgridError('Intrinsic row contributions across subgrids or row spans are not modeled; use independently sized parent rows', item.box, children.region, 'block');
                  }
                  // An auto row is minmax(auto, auto): in a grid with a height it starts at its items' minimum contributions
                  // (their min-height where they have one and no height; Grid §6.6) and grows into the free space up to
                  // their content's height (§12.6). (Measured in Chromium, Firefox and WebKit.)
                  const minimumHeight = (item: any): Rational | null | undefined => {
                    const st = item.style; if (!rows[item.row].auto || st['block-size'] !== 'auto' || st['min-block-size'] === 'auto') return undefined;
                    const pxOf = (v: string) => ['0', '0px'].includes(String(v)) ? zero : /^\d+(?:\.\d+)?px$/.test(String(v)) ? px(v) : null;
                    const least = pxOf(st['min-block-size']), edges = ['padding-top', 'padding-bottom', 'border-top', 'border-bottom'].map(key => pxOf(st[key]));
                    if (least === null || edges.includes(null)) return null;
                    const edge = edges.reduce(add as any, zero)!, size = st['box-sizing'] === 'content-box' ? add(least, edge) : least;
                    return cmp(size, edge) < 0 ? edge : size;
                  };
                  const growing = knownBlock && !sharedRows && !style.$blockFlow ? new Map(placed.map(item => [item, minimumHeight(item)] as const).filter(([, least]) => least !== undefined)) : new Map();
                  type Measured = { region: Region; bases: Expression[]; floors: Expression[] };
                  const raise = (m: Measured, item: any, height: Expression): Measured[] => {
                    const least = growing.get(item), to = (list: Expression[], value: Expression) => list.map((v, i) => i === item.row ? value : v);
                    return maximum(m.region, m.bases[item.row], height).flatMap(base => !growing.size ? [{ region: base.region, bases: to(m.bases, base.value), floors: m.floors }]
                      : maximum(base.region, m.floors[item.row], least ? sum(scalar(least), scalar(marginBlock(item))) : height).map(floor => ({ region: floor.region, bases: to(m.bases, base.value), floors: to(m.floors, floor.value) })));
                  };
                  const starts = rows.map((row: Row) => row.definite ?? scalar(row.fixed ?? row.edges ?? zero));
                  let measurements: Measured[] = [{ region: children.region, bases: starts, floors: starts }];
                  for (const item of placed.filter(item => rows[item.row].auto || rows[item.row].autoMin || (!knownBlock && rows[item.row].weight))) {
                    // In a bare fr row an item's minimum contribution is its min-height when set, or its edges for a
                    // scroll container (Grid §6.6); otherwise its measured height.
                    if (rows[item.row].autoMin) {
                      if ((item.rowSpan ?? 1) > 1) throw Object.assign(new Error(`${item.box.label} spans several rows, one of them a bare fr row; that is not modeled`), { code: 'U_LAYOUT_GRID_FR', box: item.box });
                      const st = item.style, pxOf = (v: string) => ['0', '0px'].includes(String(v)) ? zero : /^\d+(?:\.\d+)?px$/.test(String(v)) ? px(v) : null;
                      const edgesOf = ['top', 'bottom'].map(side => [pxOf(st[`padding-${side}`]), pxOf(st[`border-${side}`])]).flat();
                      let lower: Rational | null = null;
                      if (st['min-block-size'] !== 'auto') { const m = pxOf(st['min-block-size']); if (m === null || edgesOf.includes(null)) throw Object.assign(new Error(`${item.box.label}: min-height ${st['min-block-size']} in a bare fr row is not modeled`), { code: 'U_LAYOUT_GRID_FR', box: item.box }); lower = st['box-sizing'] === 'content-box' ? edgesOf.reduce(add as any, m) : m; }
                      else if (['hidden', 'auto', 'scroll'].includes(String(st['overflow-y']))) { if (edgesOf.includes(null)) throw Object.assign(new Error(`${item.box.label}: UA edges in a bare fr row are not modeled`), { code: 'U_LAYOUT_GRID_FR', box: item.box }); lower = edgesOf.reduce(add as any, zero); }
                      if (lower !== null) { const edgesTotal = edgesOf.includes(null) ? zero : edgesOf.reduce(add as any, zero); if (cmp(lower, edgesTotal!) < 0) lower = edgesTotal; measurements = bounded(measurements.flatMap(m => raise(m, item, sum(scalar(lower!), scalar(marginBlock(item)))))); continue; }
                    }
                    measurements = bounded(measurements.flatMap(m => (justified(item, m.region) ?? [{ region: m.region }]).flatMap((jr: { region: Region; offset?: Expression; inline?: Expression; share?: Rational }) => solve(item.box, { inline: jr.inline ?? itemInline(item), ...(jr.inline ? { justifyHandled: true, fitArea: itemInline(item), ...(cmp(jr.share!, zero) !== 0 ? { fitStartsInside: true } : {}) } : {}), percentInline: areaInline(item), tracks: { inline: childColumns(item) }, gridItem: true, ...(style.$blockFlow && blockFlowPercent ? { percentBlock: blockFlowPercent } : {}), ...(style.$blockFlow ? { blockFlowChild: true, ...(item.style.$collapsedTop ? { collapsedTop: true } : {}), ...(item.style.$collapsedBottom ? { collapsedBottom: true } : {}) } : {}), autoMargins: autoMargins(item) }, jr.region, ancestors, item.inherited ?? style, false).map((measured: any) => { if (!measured.block) throw Object.assign(new Error(`${item.box.label}'s height is not known, so the height of its grid row is not either`), { box: item.box }); return measured; }).flatMap((measured: any) => raise({ ...m, region: measured.region }, item, sum(measured.block, scalar(marginBlock(item))))))));
                  }
                  for (const m of measurements) {
                    let fractions = [{ region: m.region, value: scalar(0) }];
                    if (!knownBlock) for (let i = 0; i < rows.length; i++) if (rows[i].weight) {
                      const divisor = cmp(rows[i].weight, one) > 0 ? rows[i].weight : one;
                      fractions = fractions.flatMap(f => maximum(f.region, f.value, times(m.bases[i], div(one, divisor))));
                    }
                    const layouts = sharedRows ? [{ region: m.region, values: sharedRows.values, required: trackArea(sharedRows.values, rowGap, 0, rows.length) }] : knownBlock ? flex(m.region, knownBlock, rows, gaps, m.bases, !['start', 'center', 'end'].includes(style['align-content'])) : fractions.map(f => {
                      const values = rows.map((row: Row, i: number) => row.weight ? times(f.value, row.weight) : m.bases[i]);
                      return { region: f.region, values, required: sum(total(values), gaps) };
                    });
                    // Where the rows at their content's height do not fit (required), the auto rows grow from their minimums only
                    // as far as the height allows; the fr rows are at their minimums there.
                    const grownLayouts = !growing.size ? layouts : layouts.flatMap((rs: any) => {
                      const split = partition(rs.region, diff(knownBlock!, rs.required), '>='), out = split.yes.map(region => ({ ...rs, region }));
                      const unmeasured = [...growing].find(([, least]) => least === null)?.[0];
                      if (unmeasured && split.no.length) throw Object.assign(new Error(`${unmeasured.box.label}: min-height ${unmeasured.style['min-block-size']} in an auto row of a grid too short for its content is not modeled`), { code: 'U_LAYOUT_GRID_SHRINK', box: unmeasured.box, region: split.no[0] });
                      const auto = rows.map((row: Row, i: number) => row.auto ? i : -1).filter((i: number) => i >= 0), room = (i: number) => diff(m.bases[i], m.floors[i]);
                      const least = rs.values.map((v: Expression, i: number) => rows[i].auto ? m.floors[i] : v), used = sum(total(least), gaps), free = diff(knownBlock!, used);
                      const grow = (region: Region, full: number[]) => {
                        const active = auto.filter((i: number) => !full.includes(i));
                        const share = times(full.reduce((left, i) => diff(left, room(i)), free), div(one, q(active.length || 1)));
                        let cells: { region: Region; filled: number[] }[] = [{ region, filled: [] }];
                        for (const i of active) cells = cells.flatMap(cell => { const p = partition(cell.region, diff(room(i), share), '>='); return [...p.yes.map(region => ({ ...cell, region })), ...p.no.map(region => ({ region, filled: [...cell.filled, i] }))]; });
                        for (const cell of cells) {
                          if (cell.filled.length) { grow(cell.region, [...full, ...cell.filled]); continue; }
                          const values = least.map((v: Expression, i: number) => full.includes(i) ? m.bases[i] : active.includes(i) ? sum(v, share) : v);
                          out.push({ ...rs, region: cell.region, values, required: sum(total(values), gaps), natural: rs.required });
                        }
                      };
                      for (const region of split.no) {
                        const fits = partition(region, free, '>=');
                        for (const r of fits.yes) grow(r, []);
                        for (const r of fits.no) out.push({ ...rs, region: r, values: least, required: used, natural: rs.required });
                      }
                      return out;
                    });
                    // A block-flow container raised by min-block-size: its rows stay at the top (align-content: start).
                    // A block-flow container with an auto height capped by a px max-height: min(content, max-height), its
                    // rows still at the top (the content overflows the clamped box). min-block-size then wins over it.
                    const flowCap = maxBlock && !knownBlock && style.$blockFlow ? diff(maxBlock, blockEdges) : null;
                    // (A max-height below the padding and border leaves a content height of 0, not less: measured.)
                    const cappedLayouts = !flowCap ? grownLayouts : grownLayouts.flatMap((rs: any) => clamp(rs.region, flowCap).flatMap(cap => minimumOf(cap.region, rs.required, cap.value)).map(c => ({ ...rs, region: c.region, ...(c.value !== rs.required ? { raised: c.value } : {}) })));
                    for (const rs of cappedLayouts.flatMap(rs => minBlock && !knownBlock && style.$blockFlow ? minBlock(rs.region).flatMap((m: any) => maximum(m.region, rs.raised ?? rs.required, m.value).map(x => ({ ...rs, region: x.region, raised: x.value }))) : [rs])) {
                      const contentBlock = knownBlock ?? rs.raised ?? rs.required, blockSize = sum(contentBlock, blockEdges);
                      const finalAncestors = [...parents, { ...own, block: contentBlock, paddingBlock:diff(blockSize,scalar(add(px(style['border-top']),px(style['border-bottom'])))) }];
                      // A scroll container's automatic minimum size is 0 (CSS Sizing 3 §4.5): in an auto row of a grid whose
                      // height is definite and too small, Chromium shrinks that row toward the item's padding instead of
                      // its content (measured), clipping the item's content. Row sizes there are not modeled: Unknown in the
                      // region where the rows overflow.
                      // (Block flow does not shrink them: block children keep their size and overflow — measured — which is
                      // what the rows here are.)
                      if (emit && knownBlock && !style.$blockFlow) {
                        const shrinking = placed.filter(item => rows[item.row]?.auto && ['overflow-x', 'overflow-y'].some(key => item.style[key] !== 'visible'));
                        const over = shrinking.length && clip(rs.region, diff(rs.natural ?? rs.required, knownBlock), true);
                        if (over) diagnostics.push({ code: 'U_LAYOUT_GRID_SHRINK', severity: 'unknown', box: box.label, path: box.path, source: box.source, items: shrinking.map(item => item.box.label),
                          message: `${box.label}'s auto rows need more than its height here, and ${shrinking.map(item => item.box.label).join(', ')} ${shrinking.length > 1 ? 'are scroll containers' : 'is a scroll container'} (overflow not visible), whose minimum size is 0: the browser shrinks those rows below their content, which is not modeled`, ...ranges(over) });
                      }
                      const fitBlock = (box.contract?.overflowBlock ?? 'fit') === 'fit', explainBlock = () => explanation(sizeChain([...parents, { box, style }], 'block', { hostInset: options.hostBlockInset }), trackProperties('block').map(property => fact(box, style, property)));
                      // An image alone on its line with the strut's empty descent under it (strutOverflow, checklist I41):
                      // where only that descent reaches past the box, its consequence decides.
                      const strutGap = emit && knownBlock && style.$blockFlow && !own?.pageFlow ? strutOverflow(box, style, placed) : null;
                      if (emit && strutGap === null) pageFlowObligation(knownBlock ? own : { box }, contentOrigin, contentBlock, rs.required, rs.region, mustFit(box, style, 'y'), explainBlock);
                      if (strutGap !== null) {
                        const ink = diff(rs.required, scalar(strutGap)), overflowY = String(style['overflow-y']);
                        // The image itself past the box: as before. A box that scrolls for it anyway (the CSS scroll intent)
                        // scrolls strutGap further: an error only past SCROLL_GROWTH_TOLERANCE (as for an absolute box).
                        const inkOver = clip(rs.region, diff(ink, contentBlock), true);
                        if (inkOver) pageFlowObligation(own, contentOrigin, contentBlock, rs.required, inkOver, (mustFit(box, style, 'y') || (fitBlock && cmp(strutGap, q(SCROLL_GROWTH_TOLERANCE)) > 0)), explainBlock);
                        const inkFits = clip(rs.region, diff(contentBlock, ink));
                        const past = inkFits && clip(inkFits, diff(rs.required, contentBlock), true);
                        const fits = inkFits && clip(inkFits, diff(contentBlock, rs.required));
                        if (fits) pageFlowObligation(own, contentOrigin, contentBlock, rs.required, fits, mustFit(box, style, 'y'), explainBlock);
                        if (past) {
                          const topEdge = ['border-top', 'padding-top'].map(key => ['0', '0px', 'ua', undefined].includes(style[key] === undefined ? undefined : String(style[key])) ? zero : /^\d+(?:\.\d+)?px$/.test(String(style[key])) ? px(style[key]) : null);
                          // The box scrolls: the descent alone makes it scroll, its content fits (an error whatever the
                          // scroll intent).
                          if (!fitBlock || ['auto', 'scroll'].includes(overflowY) || (overflowY === 'visible' && topEdge.includes(null))) obligation(contentBlock, rs.required, box, past, 'E_LAYOUT_TRACKS', 'block', fitBlock, explainBlock);
                          else {
                            // hidden / clip: the descent is cut off, nothing is lost. visible: nothing is painted there; the
                            // scroller around the box (or the page) is judged with the descent's end (judgeOverhangs).
                            obligation(contentBlock, ink, box, past, 'E_LAYOUT_TRACKS', 'block', true, explainBlock);
                            if (overflowY === 'visible') overhangs.push({ box, path: box.path, axis: 'block', side: 'end', region: past, containingPath: box.path, containingLabel: box.label, strut: strutGap, extent: sum(scalar(add(topEdge[0]!, topEdge[1]!)), rs.required) });
                          }
                        }
                      }
                      // align-content center/end (unstretched rows in a known height): the rows move by part of the free space.
                      // The free space is what the resolved rows leave (fr rows take it all, so they do not move; measured), not the
                      // rows' required minimum.
                      const rowsUsed = rs.values ? sum(total(rs.values), gaps) : rs.required;
                      // A button's content ($buttonCentre) is centred in its content box (known, stretched or raised by
                      // min-height), and stays at the top where it overflows: half the free space, or 0.
                      const leads = style.$buttonCentre ? clamp(rs.region, times(diff(contentBlock, rowsUsed), div(one, q(2))))
                        : [{ region: rs.region, value: knownBlock && ['center', 'end'].includes(style['align-content']) ? times(diff(knownBlock, rowsUsed), style['align-content'] === 'center' ? div(one, q(2)) : one) : scalar(zero) }];
                      for (const { region: leadRegion, value: blockLead } of leads) {
                      let endings = [leadRegion];
                      // Only measured (emit false): the height is the rows' and the items are laid out when this box is. Laying
                      // them out here too measured and laid out their children again, doubling the work at every level of
                      // nesting (a few block wrappers around a grid passed the work limit). The flex lines skip it alike.
                      if (emit) for (const item of placed) endings = bounded(endings.flatMap(r0 => autoOffsets(item, r0)).flatMap(({ region: r, offset: autoLead, inline: alignedInline, justified, share: justifiedShare }) => solve(item.box, { inline: alignedInline ?? itemInline(item), ...(justified ? { justifyHandled: true, fitArea: itemInline(item), ...(cmp(justifiedShare, zero) !== 0 ? { fitStartsInside: true } : {}) } : {}), block: diff(trackArea(rs.values, rowGap, item.row, item.rowSpan), scalar(marginBlock(item))), ...gridAlign(item), percentInline: areaInline(item), ...(style.$blockFlow ? (blockFlowPercent ? { percentBlock: blockFlowPercent } : {}) : { percentBlock: trackArea(rs.values, rowGap, item.row, item.rowSpan) }), gridItem: true, ...(style.$blockFlow ? { blockFlowChild: true, ...(item.style.$collapsedTop ? { collapsedTop: true } : {}), ...(item.style.$collapsedBottom ? { collapsedBottom: true } : {}) } : {}), autoMargins: autoMargins(item), marginEnd: { inline: marginOf(item, 'right'), block: marginOf(item, 'bottom') },
                        origin:cs.shift ? offset(contentOrigin,sum(sum(sum(sum(trackStart(cs.values,columnGap,item.start),cs.shift.lead),times(cs.shift.extra,q(item.start))),scalar(marginOf(item, 'left'))),autoLead),sum(sum(trackStart(rs.values,rowGap,item.row),blockLead),scalar(marginOf(item, 'top')))) : null,
                        tracks: { inline: childColumns(item), block: trackSlice(rs.values, rowGap, box, item.row, item.rowSpan) },
                        fitInline: (box.contract?.overflow ?? 'fit') === 'fit', fitBlock: (box.contract?.overflowBlock ?? 'fit') === 'fit' }, r, finalAncestors, item.inherited ?? style, emit).map((result: any) => result.region)));
                      // A block container places an absolute child with both insets of an axis auto at its static position: before
                      // any in-flow box, the container's content edge (checklist I43; measured in Chromium, Firefox and WebKit, also
                      // with the containing block further up or the initial one). Not for a child after an in-flow box, one that
                      // was inline-level (text-align moves it), rtl, or a container whose align-content moves its content.
                      const blockStart = (item: any) => {
                        if (!style.$blockFlow || style.direction === 'rtl' || item.style.$inlineLevel || box.text || box.inline?.length) return undefined;
                        if (!['normal', 'start', 'flex-start', 'baseline', undefined].includes(style['align-content'] === undefined ? undefined : String(style['align-content']))) return undefined;
                        const before = children.children.slice(0, children.children.indexOf(item));
                        return before.every((child: any) => ['absolute', 'fixed'].includes(child.style.position) || child.style.display === 'none') ? contentOrigin : undefined;
                      };
                      for (const item of children.children.filter((child: any)=>child.style.position==='absolute')) endings = bounded(distinctRegions(endings.flatMap(r => solveOutOfFlow(item, r, finalAncestors, style, emit, blockStart(item)))));
                      for (const r of endings) results.push(finish(box, style, r, inline, contentInline, blockSize, contentBlock, available, parents, emit));
                      }
                    }
                  }
                }
              }
              }
            }
          }
        }
        }
      }
    } catch (error: any) {
      if (error.code?.startsWith('E_LAYOUT_')) issue(error.code, error.message, error.box ?? box, error.region ?? region, error.axis);
      else if (error.code === 'U_LAYOUT_FIXED_CONTAINED') diagnostics.push({ code: error.code, severity: 'unknown', message: error.message, box: error.box.label, path: error.box.path, source: error.box.source, ancestor: error.ancestor, ancestorPath: error.ancestorPath, property: error.property, ...ranges(error.region) });
      else if (error.code === 'U_LAYOUT_SUBGRID') diagnostics.push({ code: error.code, severity: 'unknown', message: error.message, box: error.box.label, path: error.box.path, source: error.box.source, axis: error.axis, ...ranges(error.region) });
      else { unknown(error.code?.startsWith('U_LAYOUT_') ? error.code : 'U_LAYOUT_GEOMETRY', error.message, error.css?.line, error.box ?? box,error.css?.file); if (error.work) diagnostics.at(-1)!.work = error.work; if (error.needs) diagnostics.at(-1)!.needs = error.needs; }
    }
    if (movedLater.length) withholdUnmoved(box, movedLater, results);
    return results;
  }
  // The environments of the root: the region and inherited style each state of options.ancestors gives it.
  let environments = [{ region: initial, style: undefined, paint: [] }];
  const styleRows: any[] = [];
  const laidOut = !diagnostics.length;
  if (laidOut) {
    try {
      for (let i = 0; i < (options.ancestors ?? []).length; i++) {
        const ancestor = options.ancestors[i];
        const host = { ...ancestor, classes: ancestor.classes ?? [], documentRoot: i === 0 && ancestor.tag === 'html', label: `ancestor:${ancestor.tag}`, path: `ancestor/${i}` };
        environments = bounded(environments.flatMap(environment => styles(host, environment.region, [], environment.style, false, false).map(state => ({ ...state, paint: [...environment.paint, paintFacts(state.style)] })).filter(state => {
          if (state.style.display === 'none') { unknown('U_LAYOUT_ANCESTOR', 'A hidden ancestor cannot provide the declared containing sizes', undefined, host); return false; }
          if (state.style['container-type'] === 'normal') return true;
          unknown('U_LAYOUT_ANCESTOR', 'Query containers need size geometry; include this ancestor in the analyzed template', undefined, host); return false;
        })));
      }
      for (const environment of environments) (ancestorPaint = environment.paint ?? [], solve(root, { root: true,origin:{inline:scalar(0),block:scalar(0)}, inline: diff(width, scalar(options.hostInset ?? 0)), block: block && options.viewport.height ? diff(height, scalar(options.hostBlockInset ?? 0)) : null }, environment.region, [], environment.style!));
    } catch (error: any) { unknown(error.code?.startsWith('U_LAYOUT_') ? error.code : 'U_LAYOUT_ANCESTOR', error.message,error.css?.line,undefined,error.css?.file); if (error.work) diagnostics.at(-1)!.work = error.work; }
  }
  // The style stage's checks (checklist F): one walk over every box and every state of its style, with no layout, so
  // the mistakes in the CSS are reported whatever the layout makes of them (and wherever it is Unknown). Each warning
  // is reported once per box. Re-layouts of the same page (hover, animation frames, slides, untransformed) skip it.
  // It runs where the layout ran or something is Unknown (not on input the layout refused with an error).
  if ((laidOut || diagnostics.some((d: any) => d.severity === 'unknown')) && relayout === undefined && !options.$animationFrame && !options.$slideVariant && !untransformed) {
    // With accessibility on, it also keeps a row per box and state that is shown (not in a closed details): its paint
    // facts and its ancestors' chain, for the rules that need no geometry (rules/contrast.ts) where the layout is Unknown.
    const chainOf = (environment: { region: Region; style: Styles | undefined; paint: Paint[]; }, ancestors: Ancestor[], next: Box, style: Styles) => [...environment.paint, ...ancestors.map((a, i) => captionBackdrop(a, ancestors[i + 1]?.box ?? next, paintFacts(a.style))), paintFacts(style)];
    const keepRow = (box: Box, region: Region, environment: { region: Region; style: Styles | undefined; paint: Paint[]; }, ancestors: Ancestor[], style: Styles, shown: boolean) => { if (shown && options.accessibility && box.popover !== true && !ancestors.some(a => a.style['content-visibility'] === 'hidden')) styleRows.push({ box, path: box.path, region, paint: paintFacts(style), chain: chainOf(environment, ancestors, box, style) }); };
    // E_LAYOUT_IMAGE_SIZE_UNDECLARED (rules/image-size-declared.ts), on every rendered state of an img or video. A box
    // that E_LAYOUT_IMAGE_UNRESERVED already reports (its file is known and its load moves the layout) is not reported
    // twice: that finding is the same missing declaration, with the file's size to declare.
    // Fallback content of a video, audio or object is not rendered (measured: no box in Chromium, Firefox and WebKit;
    // an object's shows only when its resource fails, which is not known here). A canvas's is checked: Firefox draws it.
    // A declaration with an unknown percentage basis or run-time binding is U_LAYOUT_IMAGE.
    let undeclaredImages: { key: string; box: Box; region: Region; report: () => void }[] = [];
    const imageSizeUndeclared = (box: Box, style: Styles, region: Region, ancestors: Ancestor[]) => {
      const undeclared = style.$imageUndeclared;
      if (!undeclared || box.pseudo || ancestors.some(a => ['video', 'audio', 'object'].includes(a.box?.tag)) || diagnostics.some((d: any) => d.code === 'E_LAYOUT_IMAGE_UNRESERVED' && d.path === box.path)) return;
      if (undeclared.dynamic || undeclared.uncertainBasis) {
        const message = undeclared.uncertainBasis
          ? `${box.label}: whether its percentage size reserves the image before its file loads depends on its containing box, whose size is not known before loading`
          : `${box.label}: whether its size is declared depends on a value bound at run time (a dynamic width or height attribute, style or CSS value): without it the image declares ${undeclared.missing.length === 2 ? 'no width or height' : `no ${undeclared.missing[0]} and no aspect-ratio`}. Declare a static width and height (or a width and an aspect-ratio)`;
        if (!diagnostics.some((d: any) => d.code === 'U_LAYOUT_IMAGE' && d.path === box.path && d.declaration)) diagnostics.push({ code: 'U_LAYOUT_IMAGE', severity: 'unknown', box: box.label, path: box.path, source: box.source, declaration: true,
          message, ...ranges(region) });
        return;
      }
      const missing = undeclared.missing;
      const what = missing.length === 2 ? 'no width or height' : `a ${missing[0] === 'width' ? 'height' : 'width'} but no ${missing[0]} and no aspect-ratio`;
      undeclaredImages.push({ key: JSON.stringify([box.path, ranges(region)]), box, region, report: () => findings.push({ code: 'E_LAYOUT_IMAGE_SIZE_UNDECLARED', severity: 'error', box: box.label, path: box.path, source: box.source, missing, ...(undeclared.percentHeight ? { percentHeight: true } : {}),
        message: `${box.label} declares ${what}, so its box is not reserved before its ${box.tag === 'video' ? 'video' : 'file'} loads and what follows it moves when it does. Add width and height attributes (the file's size: with a CSS width and height: auto they still give the ratio), or a definite width${missing.length === 2 ? ' (or height)' : ''} and an aspect-ratio`,
        ...ranges(region), signature: JSON.stringify([box.path, 'E_LAYOUT_IMAGE_SIZE_UNDECLARED', missing]) }) });
    };
    // The ::before/::after style is computed for pseudoWithoutContent alone, which reports only content on an element
    // that renders no pseudo-element, or a declaration other than content from a selector that is not a reset for every
    // element (*::before). Where every ::before (::after) rule that may match is such a reset without content (or all),
    // it reports nothing: the style is not computed (on a page with that reset, it was every box twice more).
    const resetOnly = /^\*?::?(?:before|after)$/i;
    const pseudoChecked = (box: Box, kind: string) => ruleCandidates(box, box.documentRoot ? (box.children ?? []).find(child => child.tag === 'body') : null)
      .some(rule => rule.selectors.some((sel: Selector) => sel.pseudoElement === kind && (!resetOnly.test(String(sel.source).replace(/\s+/g, '')) || rule.declarations.some((d: Decl) => ['content', 'all'].includes(d.property)))));
    const styleChecks = (box: Box, region: Region, ancestors: Ancestor[], inherited: Styles | undefined, environment: { region: Region; style: Styles | undefined; paint: Paint[] }, shown = true) => {
      // An open dialog's style is not computed (the UA places it); its declarations still tell a margin reset (F129).
      let states; try { states = styles(box, region, ancestors, inherited, false); } catch (error: any) { if (box.tag === 'dialog' && error?.$sources) try { dialogMarginReset(box, { $sources: error.$sources }); } catch { /* best effort */ } return; }
      for (const state of states) {
        // (Read again for the images alone, with other container queries taken to match.)
        if (!takenToMatch.size) try { cssMistakes(box, state.style, ancestors, inherited, true, state.region, undefined); } catch { /* the rest still runs */ }
        if (!takenToMatch.size) for (const kind of ['before', 'after']) if (pseudoChecked(box, kind)) try {
          const pbox = { ...box, origin: box, path: `${box.path}/${kind === 'before' ? -1 : (box.children ?? []).length}`, label: `${box.label}::${kind}`, children: [], pseudo: kind };
          for (const c of styles(pbox, state.region, ancestors, state.style, false, false, new Set([`::${kind}`]))) pseudoWithoutContent(pbox, c.style);
        } catch { /* the rest still runs */ }
        if (state.style.display === 'none') continue;
        if (shown) imageSizeUndeclared(box, state.style, state.region, ancestors);
        if (!takenToMatch.size) keepRow(box, state.region, environment, ancestors, state.style, shown);
        // A closed details shows its summary only (open 'dynamic' is not known to show the rest).
        for (const child of box.children ?? []) styleChecks(child, state.region, [...ancestors, { box, style: state.style, names: [] }], state.style, environment, shown && !(box.tag === 'details' && box.detailsOpen !== true && child.tag !== 'summary'));
        // The inline elements of a text leaf (links, spans): the checks that hold for an inline box (F36).
        const inlineChecks = (child: Box, chain: Ancestor[], parentStyle: Styles | null | undefined, at: Region) => {
          let inlineStates; try { inlineStates = styles(child, at, chain, parentStyle, false, false); } catch { return; }
          for (const c of inlineStates) {
            if (c.style.display === 'none') continue;
            if (shown) imageSizeUndeclared(child, c.style, c.region, chain);
            if (!takenToMatch.size) keepRow(child, c.region, environment, chain, c.style, shown);
            if (!takenToMatch.size) {
            try { inlineStateTransforms(child, c.style); } catch { /* the rest still runs */ }
            try { inlineTextAlignment(child, c.style); } catch { /* the rest still runs */ }
            try { inlineAutoMargin(child, c.style); } catch { /* the rest still runs */ }
            try { preserve3dInert(child, c.style); } catch { /* the rest still runs */ }
            try { inlineOverflow(child, c.style); } catch { /* the rest still runs */ }
            try { decorationNone(child, c.style, chain); } catch { /* the rest still runs */ }
            try { firstPseudoInert(child, c.style); } catch { /* the rest still runs */ }
            }
            for (const grand of child.inline ?? child.children ?? []) inlineChecks(grand, [...chain, { box: child, style: c.style, names: [] }], c.style, c.region);
          }
        };
        for (const child of box.inline ?? []) inlineChecks(child, [...ancestors, { box, style: state.style, names: [] }], state.style, state.region);
      }
    };
    // Bounded by this analysis's own work limit; the budget shared with other analyses (the variants of one page) is
    // given back, so these warnings never turn another analysis Unknown.
    const shared = budget?.remaining;
    readingStyles = true;
    const walk = () => { undeclaredImages = []; for (const environment of environments) try { styleChecks(root, environment.region, [], environment.style, environment); } catch { /* best effort */ } return new Map(undeclaredImages.map(image => [image.key, image])); };
    try {
      // An undeclared image size is an error only where it holds whether or not the container queries match: with none, all
      // and each one of them taken to match. (More than 12 queries are not tried: it is Unknown.)
      const passes = [walk()], queries = [...unmeasuredQueries];
      const images = queries.length > 0 && boxes.some(box => ['img', 'video'].includes(box.tag));
      if (images && queries.length <= 12) for (const taken of queries.length > 1 ? [queries, ...queries.map(query => [query])] : [queries]) { takenToMatch = new Set(taken); passes.push(walk()); }
      for (const [key, image] of new Map(passes.flatMap(pass => [...pass]))) {
        if (passes.every(pass => pass.has(key)) && !(images && queries.length > 12)) image.report();
        else if (!diagnostics.some((d: any) => d.code === 'U_LAYOUT_IMAGE' && d.path === image.box.path && d.declaration)) diagnostics.push({ code: 'U_LAYOUT_IMAGE', severity: 'unknown', box: image.box.label, path: image.box.path, source: image.box.source, declaration: true,
          message: `${image.box.label}: whether its size is declared depends on a container query whose container's size is not known here. Declare a width and height outside the query`, ...ranges(image.region) });
      }
    } finally { readingStyles = false; takenToMatch = new Set(); }
    if (budget) budget.remaining = shared;
  }
  // F37: a ::first-letter / ::first-line that may apply (a block container it selects, not shown to have none) restyles
  // text in a way that is not modeled.
  for (const note of firstPseudo) {
    const open = boxes.find(box => !box.pseudo && note.selectors.some((sel: Selector) => matches(sel, box, new Set([`::${sel.pseudoElement}`, ...(sel.state ? [sel.state] : [])])) && !firstInert.has(`${box.path}|${sel.source}`)));
    if (open) unknown('U_LAYOUT_SELECTOR', `${note.selector} restyles the first letter or line of ${open.label}, which is not modeled`, note.line, open, note.file);
  }
  // Absolute boxes hanging out of their containing blocks: errors only where that is clipped, scrolls or leaves the page.
  const overhang = judgeOverhangs({ geometry, overhangs }, { block, ranges });
  findings.push(...overhang.findings);
  layoutWarnings.push(...overhang.warnings);
  // Preserve compact one-dimensional diagnostics; 2-D regions retain correlated constraints.
  findings.sort((a, b) => a.signature.localeCompare(b.signature) || a.range.min - b.range.min);
  const merged = [];
  for (const finding of findings) {
    const previous = merged.at(-1);
    if (!block && previous?.signature === finding.signature && previous!.range.maxExact === finding.range.minExact && (previous!.range.maxInclusive || finding.range.minInclusive)) previous!.range = { ...previous!.range, max: finding.range.max, maxExact: finding.range.maxExact, maxInclusive: finding.range.maxInclusive };
    else merged.push({ ...finding });
  }
  diagnostics.push(...merged.map(({ signature, ...finding }) => finding));
  // An overhang inside a scroll container (no position in this pass): judged in the layout at scroll offset 0, where
  // positions inside scroll containers are exact (and clipping does not depend on the scroll offset).
  if (overhang.deferred.length) {
    const paths = new Set<string>(overhang.deferred.map((entry: any) => entry.path)), codes = new Set(['E_LAYOUT_ABSOLUTE_START', 'E_LAYOUT_ABSOLUTE_END', 'E_LAYOUT_ABSOLUTE_CLIPPED', 'E_LAYOUT_TRACKS']);
    let zero = null;
    if (pristine && !preferences.includes('scroll-zero')) try { zero = relayoutTree(structuredClone(pristine), { ...options, integrity: undefined, accessibility: undefined }, scrollbarProfile, budget, inlineSheets, [], [...preferences, 'scroll-zero']); } catch { zero = null; }
    const undecided = !zero || zero.diagnostics.some((d: any) => d.code === 'U_LAYOUT_ABSOLUTE_OVERHANG' || (d.severity === 'unknown' && paths.has(d.path)));
    if (undecided) for (const path of paths) {
      const entry = overhang.deferred.find((e: any) => e.path === path);
      if (!diagnostics.some((d: any) => d.code === 'U_LAYOUT_ABSOLUTE_OVERHANG' && d.path === path)) diagnostics.push({ code: 'U_LAYOUT_ABSOLUTE_OVERHANG', severity: 'unknown', box: entry.box.label, path, source: entry.box.source, axis: entry.axis,
        message: entry.strut !== undefined ? `${entry.box.label}'s line keeps the font's descent under its image past the box's bottom edge, inside a clipping or scrolling ancestor, and its position there is not known: whether that ancestor cuts it off or scrolls for it is not decided`
          : `${entry.box.label} hangs out of its containing block ${entry.containingLabel} inside a clipping or scrolling ancestor, and its position there is not known: whether that ancestor cuts it off or scrolls for it is not decided`, ...ranges(entry.region) });
    }
    else {
      diagnostics.push(...zero.diagnostics.filter((d: any) => codes.has(d.code) && paths.has(d.path) && d.containingBlock !== undefined).map((d: any) => ({ ...d, scrollOffset: 0 })));
      layoutWarnings.push(...(zero.layoutWarnings ?? []).filter((w: Finding) => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_GROWTH' && paths.has(w.path!)));
    }
  }
  let integrityWarnings = [], integrityExempted: any[][] = [], accessibilityWarnings = [], accessibilityNotes: string[][] = [], accessibilityExempted = [];
  if (options.integrity && !untransformed && relayout === undefined && !options.$animationFrame && !options.$slideVariant && !diagnostics.some((d: any) => d.severity === 'unknown')) {
    const judged = judgeIntegrity({ geometry, waived }, { block, targetSize: options.integrity.targetSize ?? 24, protrusion: options.integrity.protrusion ?? 'all', ranges });
    diagnostics.push(...judged.findings);
    integrityWarnings = judged.warnings; integrityExempted = [...judged.exempted, ...overhang.exempted];
  }
  // The UA canvas and text colors when the caller states them (defaultColors), unless a dark scheme may apply. The UA
  // link colors too, unless a :visited rule (never applied: links are taken as unvisited) may repaint a visited link.
  const uaDefaultColors = options.defaultColors && !preferences.includes('prefers-color-scheme:dark') && !rules.some((rule: Rule) => rule.declarations.some((d: any) => d.property === 'color-scheme' && /dark/.test(String(d.value)))) ? { canvas: '#ffffff', canvastext: '#000000', ...(rules.some((rule: Rule) => (rule.selectors ?? []).some((sel: Selector) => JSON.stringify(sel).includes('"state":"visited"'))) ? {} : { links: ['#0000ee', '#551a8b'] }) } : null;
  const accessibilityRuns = options.accessibility && !untransformed && relayout === undefined && !options.$animationFrame && !options.$slideVariant;
  const placedAccessibility = accessibilityRuns && !diagnostics.some((d: any) => d.severity === 'unknown');
  // ADR-0016 M7: where the layout is Unknown, the rules that read paint facts only run on the style stage's rows
  // (judgeContrastUnplaced: a low contrast is a warning there, not an error).
  if (accessibilityRuns && !placedAccessibility && styleRows.length) {
    const keep = accessibilityProfiles[options.accessibility.profile ?? 'all'];
    if (keep?.('text-contrast')) accessibilityWarnings.push(...judgeContrastUnplaced({ rows: styleRows }, { contrast: options.accessibility.contrast ?? 'AA', defaultColors: uaDefaultColors, ranges, block }).warnings
      .filter((w) => !w.rule || keep(w.rule)).map((w) => w.rule ? { ...w, tier: ruleTier(w.rule) } : w));
  }
  // The markup-only structure rules (the DOM's parent-child relations: lists, definition lists, ARIA context and
  // ownership) do not depend on the layout: where it is Unknown they still run, on the tree alone (no box is placed).
  if (accessibilityRuns && !placedAccessibility) {
    const keep = accessibilityProfiles[options.accessibility.profile ?? 'all'];
    const markupOnly = new Set(['list-structure', 'definition-list', 'role-parent', 'role-children']);
    try {
      const judged = judgeAccessibility({ geometry: [], waived, root, domain: initial }, { defaultColors: uaDefaultColors, hostInset: 0, hostBlockInset: 0, viewportBlock: null, viewportMin: options.viewport.min, safeArea: null, hinge: null, contrast: 'AA', targetLevel: 'AA', targetSize: 24, ranges, block });
      diagnostics.push(...judged.findings.filter((f: any) => markupOnly.has(f.rule) && (!keep || keep(f.rule))));
    } catch { /* the tree-only pass is best effort: what it cannot judge stays under the layout's Unknown */ }
  }
  if (placedAccessibility) {
    const judged = judgeAccessibility({ geometry, waived, root, domain: initial }, { embedded: options.accessibility?.document === 'embedded', frames: options.frames ?? [], listeners: options.listeners ?? [], scrollZero: preferences.includes('scroll-zero'), defaultColors: uaDefaultColors, forcedColorsHandled: rules.some((rule: Rule) => rule.preferences?.some((p: { feature: string; value: string }) => p.feature === 'forced-colors')), smoothReduced: rules.some((rule: Rule) => rule.declarations.some((d) => d.property === 'scroll-behavior') && (rule.preferences?.some((p: { feature: string; value: string }) => p.feature === 'prefers-reduced-motion'))), keyframeFrames, hostInset: options.hostInset ?? 0, hostBlockInset: options.hostBlockInset ?? 0, viewportBlock: block && options.viewport.height ? height : null, scrollPaddingDeclared: rules.some((rule: Rule) => rule.declarations.some((d) => /^scroll-padding-(?:top|bottom)$/.test(d.property))), viewportMin: options.viewport.min, safeArea: cover && options.safeArea ? { top: 0, right: 0, bottom: 0, left: 0, ...options.safeArea } : null, hinge: options.hinge ?? null, contrast: options.accessibility.contrast ?? 'AA', targetLevel: options.accessibility.targetLevel ?? 'AA', targetSize: options.accessibility.targetSize ?? (options.accessibility.targetLevel === 'AAA' ? 44 : 24), ranges, block });
    diagnostics.push(...judged.findings, ...judged.unknowns);
    placement = judged.placement;
    // Paint variants: the contrast rules run again where the CSS paints differently, and the geometry is the same (the
    // rules under these queries may only change paint). Dark color scheme: when the CSS has prefers-color-scheme: dark
    // rules (system colors stay the light ones: the color-scheme property is outside the subset). A touch screen (no
    // hover, a coarse pointer): when the CSS has rules for an input other than a mouse (#60).
    const variants = [
      { when: rules.some((rule: Rule) => rule.preferences?.some((p: { feature: string; value: string }) => p.feature === 'prefers-color-scheme' && p.value === 'dark') || rule.declarations.some((d: any) => d.property === 'color-scheme' && /\bdark\b/.test(d.value) && /\blight\b/.test(d.value))),
        preferences: ['prefers-color-scheme:dark'], label: 'prefers-color-scheme: dark' },
      { when: rules.some((rule: Rule) => rule.preferences?.some((p: any) => ['hover', 'any-hover', 'pointer', 'any-pointer'].includes(p.feature) && p.value !== preferenceValues[p.feature][0])),
        preferences: touchInput, label: 'hover: none, pointer: coarse' },
    ];
    const contrastCodes = new Set(['E_A11Y_CONTRAST', 'U_A11Y_CONTRAST', 'E_A11Y_STATE_CONTRAST', 'E_A11Y_LINK_IN_TEXT', 'U_A11Y_LINK_IN_TEXT', 'E_A11Y_FOCUS_VISIBLE']);
    // A finding that holds in the default and a variant is reported once, with `alsoUnder`.
    const same = (a: Finding, b: any) => a.code === b.code && a.path === b.path && a.message === b.message && JSON.stringify([a.range, a.heightRange, a.regionConstraints, a.state]) === JSON.stringify([b.range, b.heightRange, b.regionConstraints, b.state]);
    if (pristine) for (const variant of variants.filter(v => v.when)) {
      const painted = relayoutTree(structuredClone(pristine), { ...options, integrity: undefined }, scrollbarProfile, budget, inlineSheets, [], variant.preferences);
      for (const d of painted.diagnostics.filter((d: any) => contrastCodes.has(d.code))) {
        const base = diagnostics.find((l) => !l.preference && same(l, d));
        if (base) base.alsoUnder = [...(base.alsoUnder ?? []), variant.label];
        else diagnostics.push({ ...d, preference: variant.label, message: `${d.message} (${variant.label})` });
      }
    }
    // Text inside a scroll container under a box painted over it (U_A11Y_SCROLLED_COVER): laid out again at scroll offset
    // 0, the page's initial view, where positions inside are exact. A text start or first line hidden there is an error
    // at the initial scroll position; the other offsets stay Unknown.
    const scrolledCovers = diagnostics.filter((d: any) => d.code === 'U_A11Y_SCROLLED_COVER');
    const alignedScroller = geometry.some(row => row.overflow === 'scroll' && row.alignsContent && !row.box.documentRoot);
    if (pristine && (scrolledCovers.length || alignedScroller)) {
      const zero = relayoutTree(structuredClone(pristine), { ...options, integrity: undefined }, scrollbarProfile, budget, inlineSheets, [], ['scroll-zero']);
      // Content before a scroll container's start edge (any scroll offset: it never scrolls there).
      for (const d of zero.diagnostics.filter((d: any) => d.code === 'E_A11Y_SCROLL_START_UNREACHABLE'))
        if (!diagnostics.some((x: any) => x.code === d.code && x.path === d.path && x.edge === d.edge && JSON.stringify([x.range, x.heightRange]) === JSON.stringify([d.range, d.heightRange]))) diagnostics.push(d);
      // The scroll range from offset 0: the end of a scroller's content covered at every offset.
      for (const d of zero.diagnostics.filter((d: any) => d.code === 'E_A11Y_SCROLL_END_COVERED'))
        if (scrolledCovers.some((u: any) => d.path.startsWith(`${u.path}/`) && u.cover === d.cover) && !diagnostics.some((x: any) => x.code === d.code && x.path === d.path && JSON.stringify([x.range, x.heightRange]) === JSON.stringify([d.range, d.heightRange]))) diagnostics.push(d);
      for (const d of zero.diagnostics.filter((d: any) => ['E_A11Y_TEXT_START_OBSCURED', 'E_A11Y_TEXT_LINE_OBSCURED'].includes(d.code)))
        if (scrolledCovers.some((u: any) => d.path.startsWith(`${u.path}/`) && u.cover === d.cover) && !diagnostics.some((x: any) => x.code === d.code && x.path === d.path && JSON.stringify([x.range, x.heightRange, x.regionConstraints]) === JSON.stringify([d.range, d.heightRange, d.regionConstraints])))
          diagnostics.push({ ...d, scrollOffset: 0, message: `${d.message} (at the initial scroll position of ${scrolledCovers.find((u: any) => d.path.startsWith(`${u.path}/`))!.box}; other scroll offsets are not checked)` });
      // A target inside a scroll container under a box that is not scrolled with it (occluded-target's Unknown names
      // the target and the cover): covered at the initial scroll offset is an error there, by a box that paints
      // (E_A11Y_OCCLUDED) or by one that paints nothing (E_A11Y_INVISIBLE_BLOCKER).
      // (A frame's pairs are Unknown: U_A11Y_FRAME_OCCLUDED, U_A11Y_FRAME_INVISIBLE_BLOCKER.)
      for (const d of zero.diagnostics.filter((d: any) => ['E_A11Y_OCCLUDED', 'E_A11Y_CLICK_SHADOWED', 'E_A11Y_INVISIBLE_BLOCKER', 'U_A11Y_FRAME_OCCLUDED', 'U_A11Y_FRAME_INVISIBLE_BLOCKER'].includes(d.code))) {
        const u = scrolledCovers.find((u: any) => u.rule === 'occluded-target' && u.targets?.includes(d.path) && u.cover === d.cover);
        if (u && !diagnostics.some((x: any) => x.code === d.code && x.path === d.path && x.cover === d.cover && JSON.stringify([x.range, x.heightRange, x.regionConstraints]) === JSON.stringify([d.range, d.heightRange, d.regionConstraints])))
          diagnostics.push({ ...d, scrollOffset: 0, message: `${d.message} (at the initial scroll position of ${u.box}; other scroll offsets are not checked)` });
      }
    }
    // Hit testing inside overflow: hidden boxes (ad slots and overlays clip their frame and close control): those boxes
    // are scroll containers, so their content has no position in this pass, and a transparent wrapper looks like an
    // invisible blocker, or a layer like a trap without a way out. Nobody can scroll an overflow: hidden box, so the
    // page laid out at scroll offset 0 gives where that content hit-tests: the occlusion, blocker and trap findings of
    // the covered controls and the layers are taken from there.
    const hitCodes = new Set(['E_A11Y_OCCLUDED', 'E_A11Y_CLICK_SHADOWED', 'E_A11Y_INVISIBLE_BLOCKER', 'U_A11Y_FRAME_OCCLUDED', 'U_A11Y_FRAME_INVISIBLE_BLOCKER', 'E_A11Y_CLICK_TRAP', 'U_A11Y_CLICK_TRAP']);
    const hiddenRows = geometry.filter(row => row.overflow === 'clip' && row.overflowValue === 'hidden' && !row.box.documentRoot && row.path !== root.path);
    // A box inside one that paints in a layer of its own (positioned, z-index, transform, opacity) may be the only cover
    // of a control the hidden box itself paints under: the first pass places neither it nor any finding.
    const layered = (row: Row) => (row.position && row.position !== 'static') || row.zIndex !== null && row.zIndex !== undefined || (row.paint?.transform ?? 'none') !== 'none' || !['1', undefined].includes(row.paint?.opacity);
    const unplacedLayer = geometry.some(row => !row.origin && layered(row) && row.paint?.pointerEvents !== 'none' && hiddenRows.some(h => row.path.startsWith(`${h.path}/`)));
    // A frame there is a covered side on its own (U_A11Y_FRAME_OCCLUDED): a static sibling painted after it may be its
    // only cover, with no control or layer to ask for offset 0. (Which frames are targets, offset 0 decides: frameTarget.)
    const unplacedFrame = geometry.some(row => !row.origin && row.box.tag === 'iframe' && !row.box.pseudo && row.paint?.pointerEvents !== 'none' && hiddenRows.some(h => row.path.startsWith(`${h.path}/`)));
    if (pristine && hiddenRows.length && (unplacedLayer || unplacedFrame ||diagnostics.some((d: Finding) => ['E_A11Y_INVISIBLE_BLOCKER', 'E_A11Y_CLICK_TRAP', 'U_A11Y_CLICK_TRAP'].includes(d.code)))) {
      let zero = null;
      try { zero = relayoutTree(structuredClone(pristine), { ...options, integrity: undefined }, scrollbarProfile, budget, inlineSheets, [], ['scroll-zero']); } catch { zero = null; }
      // (Unknown accessibility findings there are fine; a layout that is not decided at offset 0 is not used.)
      if (zero && !zero.diagnostics.some((d: Finding) => d.severity === 'unknown' && !d.rule)) {
        // Every hit-testing finding comes from offset 0: of the controls the first pass judged (replaced), and of those it
        // could not place or found nothing on (inside an overflow: hidden box, or under a cover only offset 0 places).
        const keep = (d: Finding) => !hitCodes.has(d.code);
        const taken = zero.diagnostics.filter((d: Finding) => hitCodes.has(d.code));
        for (let i = diagnostics.length - 1; i >= 0; i--) if (!keep(diagnostics[i])) diagnostics.splice(i, 1);
        diagnostics.push(...taken.map((d: Finding) => ({ ...d, scrollOffset: 0 })));
      }
    }
    // Focus rules that change layout: each focusable box they can reach is laid out again focused, and the geometric
    // focus findings for that box come from that layout instead of the unfocused one.
    if (pristine && rules.some((rule: Rule) => rule.stateLayout)) {
      const geometricFocus = new Set(['E_A11Y_FOCUS_OBSCURED', 'E_A11Y_FOCUS_OFFSCREEN', 'E_A11Y_FOCUS_CLIPPED', 'E_A11Y_FOCUS_SCROLLED_UNDER', 'E_A11Y_FOCUS_AREA', 'E_A11Y_FOCUS_CLIPPED_AWAY']);
      const layoutRules = rules.filter((rule: Rule) => rule.stateLayout);
      const all = []; (function walk(box: Box, chain: Box[]) { all.push({ box, chain }); for (const child of box.children ?? []) walk(child, [...chain, box]); })(root, []);
      const reached = ({ box, chain }: { box: Box; chain: Box[] }) => layoutRules.some((rule: Rule) => rule.selectors.some((selector: Selector) => (selector.state !== 'focus-within' && matches(selector, box, new Set(['focus', 'focus-visible', 'focus-within']))) || (selector.state === 'focus-within' && [...chain, box].some(a => matches(selector, a, new Set(['focus-within']))))));
      for (const entry of all.filter(entry => focusableBox(entry.box) && reached(entry))) {
        const focused = relayoutTree(structuredClone(pristine), { ...options, integrity: undefined }, scrollbarProfile, budget, inlineSheets, [], [`focus-at:${entry.box.path}`]);
        for (let i = diagnostics.length - 1; i >= 0; i--) if (diagnostics[i].path === entry.box.path && geometricFocus.has(diagnostics[i].code)) diagnostics.splice(i, 1);
        if (hasUnknown(focused.diagnostics)) { diagnostics.push({ code: 'U_A11Y_FOCUS_LAYOUT', severity: 'unknown', message: `${entry.box.label}: its focused layout is not decided (${focused.diagnostics.find((d: any) => d.severity === 'unknown')?.message ?? 'unknown'})`, box: entry.box.label, path: entry.box.path, rule: 'focus-obscured' }); continue; }
        for (const d of focused.diagnostics.filter((d: any) => d.path === entry.box.path && geometricFocus.has(d.code))) diagnostics.push({ ...d, message: `${d.message} (in its focused layout)`, focusedLayout: true });
        // Boxes the focused layout moves (a :focus border or padding that changes size): Layout Instability excuses
        // shifts right after a key press, but the content still jumps under the keyboard user. Compared like hover.
        const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
        const r = (v: any) => { const [n, d = '1'] = String(v ?? '0').split('/'); return div(q(n), q(d)); };
        const at = (a: any, w: Rational, h: Rational) => add(add(r(a.constant), mul(r(a.coefficient), w)), mul(r(a.heightCoefficient), h));
        for (const row of sizes) {
          if (layoutWarnings.some(w => w.code === 'W_LAYOUT_FOCUS_SHIFT' && w.path === row.path && w.focusedPath === entry.box.path) || !rect(row) || !row.$shown?.region) continue;
          for (const other of focused.sizes.filter((o: Row) => o.path === row.path && rect(o) && o.$shown?.region)) {
            const shared = intersect(row.$shown.region, other.$shown.region);
            if (!shared) continue;
            const moved = ['inlineStart', 'blockStart'].flatMap(field => shared.vertices.map((v: any) => ({ field, v, delta: sub(at(rect(other)[field], v.x, v.y), at(rect(row)[field], v.x, v.y)) })).filter((c: any) => cmp(c.delta, zero) !== 0).slice(0, 1));
            if (!moved.length) continue;
            const { field, v, delta } = moved[0];
            layoutWarnings.push({ code: 'W_LAYOUT_FOCUS_SHIFT', severity: 'warning', box: row.box, path: row.path, focused: entry.box.label, focusedPath: entry.box.path, field, delta: exact(delta),
              message: `Focusing ${entry.box.label} moves ${row.box} (${field} by ${number(delta)}px at viewport ${number(v.x)}px${block ? ` × ${number(v.y)}px` : ''}): the content jumps as the keyboard user tabs. Draw the focus with outline or box-shadow, or keep the size (border-color instead of border-width)` });
            break;
          }
        }
      }
    }
    // Profile: drop the rules outside it; every accessibility row carries its usefulness tier.
    const keep = accessibilityProfiles[options.accessibility.profile ?? 'all'];
    if (!keep) throw Object.assign(new Error(`Unknown accessibility profile ${options.accessibility.profile}`), { code: 'U_LAYOUT_OPTIONS' });
    const tiered = (list: any) => list.filter((d: any) => !d.rule || keep(d.rule)).map((d: any) => d.rule ? { ...d, tier: ruleTier(d.rule) } : d);
    const kept = diagnostics.flatMap((d: any) => d.rule && accessibilityRules.includes(d.rule) ? tiered([d]) : [d]);
    diagnostics.length = 0; diagnostics.push(...kept);
    accessibilityWarnings = tiered(judged.warnings); accessibilityNotes = judged.notes; accessibilityExempted = judged.exempted;
  }
  // accessible-name from the markup alone, where the layout is Unknown (and the geometric checks did not run): a button
  // or link with no text, no image text and no naming attribute has no name whatever its geometry. It is reported
  // only when no CSS rule could hide it (display: none, visibility hidden/collapse, content-visibility: hidden) or
  // give it generated text (content), and no ancestor hides it from the accessibility tree.
  else if (options.accessibility && !untransformed && relayout === undefined && !options.$animationFrame && !options.$slideVariant
    && !rules.some((rule: Rule) => rule.declarations.some((d: any) => d.property === 'content' || (d.property === 'display' && String(d.value) === 'none') || (d.property === 'visibility' && /hidden|collapse/.test(String(d.value))) || (d.property === 'content-visibility' && String(d.value) === 'hidden')))) {
    const speaks = (box: Box) => box.text || box.inline?.length || (box.textContent ?? '').trim() || (box.tag === 'img' && (box.alt ?? '').trim()) || box.alt === undefined && box.tag === 'img' || (box.tag === 'svg' && box.named) || (box.children ?? []).some(speaks) || (box.inline ?? []).some(speaks);
    // label elements by for= (a field is labelled by a wrapping label or label[for=id] whose text is present).
    const labelsFor = new Map(); (function collect(box) { if (box.tag === 'label' && box.labelFor) labelsFor.set(box.labelFor, [...(labelsFor.get(box.labelFor) ?? []), box]); for (const child of [...(box.children ?? []), ...(box.inline ?? [])]) collect(child); })(root);
    const labelSpeaks = (label: Box, field: Box) => label.text || (label.textContent ?? '').trim() || [...(label.children ?? []), ...(label.inline ?? [])].some(child => child !== field && speaks(child));
    const fieldOf = (box: Box) => ['select', 'textarea'].includes(box.tag) || (box.tag === 'input' && !['hidden', 'submit', 'reset', 'button', 'image'].includes(box.inputType!));
    const widget = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'textbox', 'searchbox', 'combobox', 'treeitem', 'gridcell']);
    const owners: Record<string, any> = { option: ['listbox'], treeitem: ['tree'], gridcell: ['grid', 'treegrid'], menuitem: ['menu', 'menubar'], menuitemcheckbox: ['menu', 'menubar'], menuitemradio: ['menu', 'menubar'] };
    const roleOfBox = (box: Box) => box.role && box.role !== 'dynamic' ? box.role.split(/\s+/)[0] : undefined;
    const walk = (box: Box, hidden: boolean, wrappingLabel: Box | null = null, ancestorsRoles: string[] = []) => {
      // UA-hidden: a popover (closed until shown), a dialog that is not open, and a closed details' content.
      const gone = hidden || box.ariaHidden || box.hiddenAttr || box.inert || box.popover || (box.tag === 'dialog' && box.dialogOpen !== true) || box.tag === 'template';
      const control = !box.pseudo && (box.tag === 'button' || (box.tag === 'a' && box.focusable !== false && box.href !== undefined));
      // An exposed img without an alt attribute (role none/presentation or aria-hidden take it out of the tree).
      if (box.tag === 'img' && !box.pseudo && !gone && box.alt === undefined && !['none', 'presentation'].includes(String(box.role ?? '').split(/\s+/)[0]))
        diagnostics.push({ code: 'E_A11Y_IMAGE_ALT', severity: 'error', box: box.label, path: box.path, source: box.source, rule: 'image-alt', ...ranges(initial),
          message: `${box.label} has no alt; use alt="" if it is decorative (checked from the markup; the layout was not analysed)` });
      if (control && !gone && !box.named && !box.labelledBy && !speaks(box))
        diagnostics.push({ code: 'E_A11Y_NAME', severity: 'error', box: box.label, path: box.path, source: box.source, rule: 'accessible-name', ...ranges(initial),
          message: `${box.label} has no accessible name: no text, no image text and no aria-label, aria-labelledby or title (checked from the markup; the layout was not analysed)` });
      // form-label: a field with no aria name and no label with text (label[for] or a wrapping label).
      if (!box.pseudo && !gone && fieldOf(box) && box.named !== 'dynamic' && box.inputType !== 'dynamic' && !labelsFor.has('dynamic')) {
        const labelled = box.named === true || (wrappingLabel && labelSpeaks(wrappingLabel, box)) || (box.id && (labelsFor.get(box.id) ?? []).some((l: Box) => labelSpeaks(l, box)));
        if (!labelled && !box.labelledBy) diagnostics.push(box.placeholder
          ? { code: 'W_A11Y_PLACEHOLDER_LABEL', severity: 'warning', box: box.label, path: box.path, source: box.source, rule: 'form-label', ...ranges(initial), message: `${box.label} is named only by its placeholder, which disappears on input (checked from the markup; the layout was not analysed)` }
          : { code: 'E_A11Y_LABEL', severity: 'error', box: box.label, path: box.path, source: box.source, rule: 'form-label', ...ranges(initial), message: `${box.label} has no label: add a visible <label>, aria-label, aria-labelledby or title (checked from the markup; the layout was not analysed)` });
      }
      // interactive-role-focusable: a widget role on an element that cannot take focus (items of a composite widget get it
      // from their owner).
      const role = roleOfBox(box);
      if (!box.pseudo && !gone && role && widget.has(role) && !(owners[role] ?? []).some((o: string) => ancestorsRoles.includes(o))
        && !(box.focusable === true || box.tabIndex! >= 0 || ['button', 'input', 'select', 'textarea'].includes(box.tag) || (box.tag === 'a' && box.href !== undefined && box.focusable !== false)))
        diagnostics.push({ code: 'E_A11Y_ROLE_FOCUS', severity: 'error', box: box.label, path: box.path, source: box.source, rule: 'interactive-role-focusable', ...ranges(initial), message: `${box.label} has role ${role} but cannot take focus; add tabindex="0" (checked from the markup; the layout was not analysed)` });
      for (const child of [...(box.children ?? []), ...(box.inline ?? [])]) walk(child, gone || (box.tag === 'details' && box.detailsOpen !== true && child.tag !== 'summary'), box.tag === 'label' ? box : wrappingLabel, role ? [...ancestorsRoles, role] : ancestorsRoles);
    };
    walk(root, false);
  }
  // Layout rectangles: a transform moves the painted box but not the layout box (a layout shift ignores it; measured
  // in docs/cls-evaluation.md). With a transform anywhere, every row's layoutRect comes from the untransformed
  // re-layout, matched by path and condition region; a row without a match gets layoutRect null (not decided).
  // A flash colour can be unknown while the layout is decided. Use the same rectangle source
  // for the base layout and the keyframe layout in that case too.
  const blocksGeometry = (d: Finding) => d.severity === 'unknown' && d.code !== 'U_A11Y_FLASH';
  if (laidOut && pristine && sawTransform && !diagnostics.some(blocksGeometry)) {
    const plain = relayoutTree(structuredClone(pristine), options, scrollbarProfile, budget, inlineSheets, [], [...preferences, 'untransformed']);
    // Rows correspond by path and condition polygon (its vertices; constraints may repeat redundant bounds).
    const key = (row: Row) => JSON.stringify([row.path, row.range, row.heightRange, row.region?.vertices]);
    const byKey = new Map();
    if (!hasUnknown(plain.diagnostics)) for (const row of plain.sizes) byKey.set(key(row), byKey.has(key(row)) ? null : row);
    for (const row of sizes) { const match = byKey.get(key(row)); row.layoutRect = match?.rect ?? null; }
  }
  // Layout shifts from :hover rules that change layout: each box such a rule matches is hovered in a re-layout, and
  // every box's layout start position (inlineStart, blockStart) is compared on the same condition region. An affine
  // difference vanishes on a convex region exactly when it vanishes at its vertices, so the check is exact.
  if (pristine && relayout === undefined && !options.$animationFrame && !options.$slideVariant && rules.some((rule: Rule) => rule.hoverLayout) && !diagnostics.some((d: any) => d.severity === 'unknown')) {
    const hoverRules = rules.filter((rule: Rule) => rule.hoverLayout);
    const targets = []; (function walk(box) { if (hoverRules.some((rule: Rule) => rule.selectors.some((selector) => matches(selector, box, new Set(['hover']))))) targets.push(box); for (const child of box.children ?? []) walk(child); })(root);
    // Rows correspond by path and condition polygon (its vertices; constraints may repeat redundant bounds).
    const key = (row: Row) => JSON.stringify([row.path, row.range, row.heightRange, row.region?.vertices]);
    const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
    const r = (v: any) => { const [n, d = '1'] = String(v ?? '0').split('/'); return div(q(n), q(d)); };
    const at = (a: any, w: Rational, h: Rational) => add(add(r(a.constant), mul(r(a.coefficient), w)), mul(r(a.heightCoefficient), h));
    for (const target of targets.slice(0, 64)) {
      const hover = relayoutTree(structuredClone(pristine), options, scrollbarProfile, budget, inlineSheets, [], [`hover-at:${target.path}`]);
      // A dynamic value that wins only while hovered: the hovered layout depends on a value nobody declared.
      for (const d of hover.diagnostics.filter((d: any) => d.code === 'E_LAYOUT_DYNAMIC_VALUE'))
        if (!diagnostics.some((x: any) => x.code === d.code && x.path === d.path && (x.message === d.message || x.message === `${d.message} (in its hovered layout)`))) diagnostics.push({ ...d, message: `${d.message} (in its hovered layout)`, hoveredLayout: true });
      if (hasUnknown(hover.diagnostics)) { diagnostics.push({ code: 'U_LAYOUT_HOVER_SHIFT', severity: 'unknown', message: `${target.label}: its hovered layout is not decided (${hover.diagnostics.find((d: any) => d.severity === 'unknown')?.message ?? 'unknown'})`, box: target.label, path: target.path }); continue; }
      // Each base row against each hovered row of the same box, on the intersection of their condition regions.
      const undecided = [...sizes, ...hover.sizes].find(row => !rect(row) || !row.$shown?.region);
      if (undecided) { diagnostics.push({ code: 'U_LAYOUT_HOVER_SHIFT', severity: 'unknown', message: `${target.label}: the hovered layout of ${undecided.box} cannot be compared (it has no layout rectangle)`, box: target.label, path: target.path }); continue; }
      const reported = new Set();
      for (const row of sizes) for (const other of hover.sizes.filter((o: any) => o.path === row.path)) {
        const shared = intersect(row.$shown.region, other.$shown.region);
        if (!shared || reported.has(row.path)) continue;
        const moved = ['inlineStart', 'blockStart'].flatMap(field => shared.vertices.map((v: any) => ({ field, v, delta: sub(at(rect(other)[field], v.x, v.y), at(rect(row)[field], v.x, v.y)) })).filter((c: any) => cmp(c.delta, zero) !== 0).slice(0, 1));
        if (!moved.length) continue;
        reported.add(row.path);
        const { field, v, delta } = moved[0];
        const scoreBound = block ? shiftScoreBound(sizes, hover.sizes, () => true, v) : null;
        diagnostics.push({ code: 'E_LAYOUT_HOVER_SHIFT', severity: 'error', box: row.box, path: row.path, hovered: target.label, hoveredPath: target.path, field, delta: exact(delta), ...(scoreBound !== null ? { scoreBound } : {}),
          message: `Hovering ${target.label} moves ${row.box} (${field} by ${number(delta)}px at viewport ${number(v.x)}px${block ? ` × ${number(v.y)}px` : ''}): a layout shift without an excusing input. Change paint or transform on :hover, or reserve the space`, ...ranges(shared) });
      }
    }
  }
  // :active rules that change layout: each box such a rule matches is laid out again pressed, by a pointer (:active and
  // :hover) and by a key (:active alone), and that layout is checked like the base one. A shift is not reported: it follows
  // a pointer or key press, which Chromium excuses from layout shifts (hadRecentInput). Findings of the pressed layout that
  // the base layout does not have are reported for the pressed state; an undecided pressed layout is Unknown.
  if (pristine && relayout === undefined && !options.$animationFrame && !options.$slideVariant && rules.some((rule: Rule) => rule.activeLayout) && !diagnostics.some((d: any) => d.severity === 'unknown')) {
    const activeRules = rules.filter((rule: Rule) => rule.activeLayout);
    const targets = []; (function walk(box) { if (activeRules.some((rule: Rule) => rule.selectors.some((selector: any) => matches(selector, box, new Set(['active', 'hover'])) || matches(selector, box, new Set(['active']))))) targets.push(box); for (const child of box.children ?? []) walk(child); })(root);
    const seen = new Set(diagnostics.map((d: any) => `${d.code}|${d.path}|${d.message}`));
    for (const target of targets.slice(0, 64)) for (const press of [[`hover-at:${target.path}`, `active-at:${target.path}`], [`active-at:${target.path}`]]) {
      const active = relayoutTree(structuredClone(pristine), options, scrollbarProfile, budget, inlineSheets, [], press);
      const how = press.length === 2 ? 'with a pointer' : 'with a key';
      if (hasUnknown(active.diagnostics)) { diagnostics.push({ code: 'U_LAYOUT_ACTIVE', severity: 'unknown', box: target.label, path: target.path, pressed: target.label, message: `${target.label}: its pressed layout (:active, ${how}) is not decided (${active.diagnostics.find((d: any) => d.severity === 'unknown')?.message ?? 'unknown'})` }); break; }
      for (const d of active.diagnostics.filter((d: Finding) => d.severity === 'error')) {
        const id = `${d.code}|${d.path}|${d.message}`;
        if (seen.has(id)) continue;
        seen.add(id);
        diagnostics.push({ ...d, pressed: target.label, pressedPath: target.path, message: `While ${target.label} is pressed (:active, ${how}): ${d.message}` });
      }
    }
  }
  // Layout shifts from CSS animations of layout properties (margin, size, insets, padding, …; transform and opacity
  // never shift, measured): the page is laid out at each keyframe's declarations, and any box whose layout start
  // moves where the animation runs is reported. Frames between keyframes are not enumerated: a shift at a keyframe
  // is a shift every iteration (an infinite animation shifts every frame; docs/cls-evaluation.md).
  // Undecided keyframe colours still leave the rectangle comparison available. Keep the flash
  // diagnostic (and overall Unknown); all other unknowns still block the comparison.
  if (laidOut && pristine && relayout === undefined && !options.$animationFrame && !options.$slideVariant && animated.length && !diagnostics.some(blocksGeometry)) {
    const r = (v: string | undefined) => { const [n, d = '1'] = String(v ?? '0').split('/'); return div(q(n), q(d)); };
    const at = (a: any, w: Rational, h: Rational) => add(add(r(a.constant), mul(r(a.coefficient), w)), mul(r(a.heightCoefficient), h));
    const rect = (row: Row) => row.layoutRect !== undefined ? row.layoutRect : row.rect;
    const seen = new Set();
    for (const entry of animated) {
      const id = `${entry.box.path}|${entry.name}`;
      if (seen.has(id) || seen.size >= 32) continue;
      seen.add(id);
      const where = animated.filter(other => `${other.box.path}|${other.name}` === id).map(other => other.region);
      const reported = new Set();
      const states = []; let complete = true; // keyframe layouts for the score bound
      // The keyframes and the frames at the easing's extremes (an overshoot carries a value past its keyframes).
      const logical: Record<string, any> = { width: 'inline-size', height: 'block-size', 'min-width': 'min-inline-size', 'min-height': 'min-block-size', 'max-width': 'max-inline-size', 'max-height': 'max-block-size' };
      const eased = easedFrames(keyframeFrames.get(entry.name)!, { easing: entry.easing, rem: unitContext.rootFontSize ? number(unitContext.rootFontSize) : undefined, base: new Proxy({}, { get: (_, property) => { const v = entry.style[logical[property as any] ?? property]; return entry.position === 'relative' && ['top', 'bottom', 'left', 'right'].includes(property as any) && v === 'auto' ? '0px' : v; } }) });
      if (eased.unknown) { diagnostics.push({ code: 'U_LAYOUT_ANIMATION_SHIFT', severity: 'unknown', message: `${entry.box.label}: animation ${entry.name}: ${eased.unknown}`, box: entry.box.label, path: entry.box.path }); continue; }
      for (const frame of eased.frames) {
        const label = frame.extreme ? `${entry.name} between ${frame.extreme.from} and ${frame.extreme.to} (the easing ${frame.extreme.easing} ${frame.extreme.y > 1 || frame.extreme.y < 0 ? 'overshoots' : 'turns'} to ${frame.extreme.value})` : `${entry.name} at ${number(q(String(Math.round(frame.offset * 1e4) / 100)))}%`;
        // Margins are laid out again like any other layout property (the boxes after the animated one move too, and the
        // frame enters the score bound). Only a relative box's offsets move it alone, without a re-layout.
        const starts: Record<string, any> = {};
        // A position: relative box's offsets move it alone, by the change from its own offset (CSS 2 §9.4.3: top wins
        // over bottom, left over right in ltr). An rtl box is laid out again instead.
        let offsetsOnly = false;
        if (entry.position === 'relative' && entry.style.direction !== 'rtl') {
          offsetsOnly = frame.layout.split(';').filter((d: string) => d.trim()).every((d: string) => ['top', 'bottom', 'left', 'right'].includes(d.split(':')[0].trim().toLowerCase()) && /^\s*(?:-?(?:\d+(?:\.\d+)?|\.\d+)px|0)\s*$/.test(d.split(':').slice(1).join(':')));
          const pxOf = (v: any) => v === 'auto' || v === undefined ? 0 : /^-?(?:\d+(?:\.\d+)?|\.\d+)px$|^0$/.test(String(v)) ? Number.parseFloat(v) || 0 : null;
          const own = (side: string) => entry.style[side] ?? 'auto';
          for (const decl of frame.layout.split(';')) {
            const [prop, ...rest] = decl.split(':'), name = prop.trim().toLowerCase(), value = rest.join(':').trim();
            if (!['top', 'bottom', 'left', 'right'].includes(name)) continue;
            const [next, base] = [pxOf(value), pxOf(own(name))];
            if (next === null || base === null) continue;
            const field = ['top', 'bottom'].includes(name) ? 'blockStart' : 'inlineStart';
            if (name === 'bottom' && own('top') !== 'auto') continue;
            if (name === 'right' && own('left') !== 'auto') continue;
            const delta = (['bottom', 'right'].includes(name) ? -1 : 1) * (next - base);
            if (delta !== 0) starts[field] = `${Math.round(delta * 1e4) / 1e4}px`;
          }
        }
        const shifted = Object.entries(starts).find(([, value]) => /^-?\d+(?:\.\d+)?px$/.test(value) && Number.parseFloat(value) !== 0);
        if (shifted && !reported.has(entry.box.path) && !['absolute', 'fixed'].includes(entry.position)) {
          reported.add(entry.box.path);
          diagnostics.push({ code: 'E_LAYOUT_ANIMATION_SHIFT', severity: 'error', box: entry.box.label, path: entry.box.path, animated: entry.box.label, animatedPath: entry.box.path, animation: entry.name, offset: frame.offset, field: shifted[0], delta: exact(q(shifted[1].replace(/px$/, ''))),
            message: `Animation ${label} on ${entry.box.label} moves its relative offset by ${shifted[1]}, which moves it (${shifted[0]}): a layout shift while it runs. Animate transform (translate) instead`, ...ranges(entry.region) });
          complete = false;
          continue;
        }
        // Offsets that move nothing (bottom under a set top, an unchanged value): the layout is the box's own.
        if (offsetsOnly) { states.push({ offset: frame.offset, sizes }); continue; }
        const moved = relayoutTree(structuredClone(pristine), { ...options, $animationFrame: { path: entry.box.path, css: frame.layout } }, scrollbarProfile, budget, inlineSheets, [], preferences);
        // A dynamic value in a keyframe that wins there: the frame's layout depends on a value nobody declared.
        for (const d of moved.diagnostics.filter((d: any) => d.code === 'E_LAYOUT_DYNAMIC_VALUE'))
          if (!diagnostics.some((x: any) => x.code === d.code && x.path === d.path && (x.message === d.message || x.message === `${d.message} (at keyframe ${label})`))) diagnostics.push({ ...d, message: `${d.message} (at keyframe ${label})`, animationFrame: { animation: entry.name, offset: frame.offset } });
        const blocker: any = moved.diagnostics.find(blocksGeometry);
        if (blocker || (hasUnknown(moved.diagnostics) && !moved.sizes?.length)) {
          complete = false;
          diagnostics.push({ code: 'U_LAYOUT_ANIMATION_SHIFT', severity: 'unknown', message: `${entry.box.label}: the layout at keyframe ${label} is not decided (${blocker?.message ?? 'no boxes'})`, box: entry.box.label, path: entry.box.path });
          continue;
        }
        if (!moved.sizes?.length) { complete = false; continue; }
        states.push({ offset: frame.offset, sizes: moved.sizes });
        const undecided = [...sizes, ...moved.sizes].find(row => !rect(row) || !row.$shown?.region);
        if (undecided) { diagnostics.push({ code: 'U_LAYOUT_ANIMATION_SHIFT', severity: 'unknown', message: `${entry.box.label}: the layout of ${undecided.box} at keyframe ${label} cannot be compared (it has no layout rectangle)`, box: entry.box.label, path: entry.box.path }); continue; }
        for (const row of sizes) for (const other of moved.sizes.filter((o: any) => o.path === row.path)) {
          if (reported.has(row.path)) continue;
          for (const running of where) {
            const both = intersect(row.$shown.region, other.$shown.region), shared = both && intersect(both, running);
            if (!shared) continue;
            const change = ['inlineStart', 'blockStart'].flatMap(field => shared.vertices.map((v: any) => ({ field, v, delta: sub(at(rect(other)[field], v.x, v.y), at(rect(row)[field], v.x, v.y)) })).filter((c) => cmp(c.delta, zero) !== 0).slice(0, 1))[0];
            if (!change) continue;
            reported.add(row.path);
            diagnostics.push({ code: 'E_LAYOUT_ANIMATION_SHIFT', severity: 'error', box: row.box, path: row.path, animated: entry.box.label, animatedPath: entry.box.path, animation: entry.name, offset: frame.offset, field: change.field, delta: exact(change.delta),
              message: `Animation ${label} on ${entry.box.label} moves ${row.box} (${change.field} by ${number(change.delta)}px at viewport ${number(change.v.x)}px${block ? ` × ${number(change.v.y)}px` : ''}): a layout shift while it runs (every frame it moves). Animate transform (translate/scale) instead of layout properties`, ...ranges(shared) });
            break;
          }
        }
      }
      // The score bound of one 5 s session window (Chromium's CLS window), under the premise that boxes move
      // monotonically between keyframes. Missing 0% / 100% keyframes are the box's own (base) layout.
      const found: Finding[] = diagnostics.filter((d: any) => d.code === 'E_LAYOUT_ANIMATION_SHIFT' && d.animatedPath === entry.box.path && d.animation === entry.name);
      // Scroll-driven: the shifts happen as the page scrolls (not input for CLS), as often as it is scrolled; no time
      // window bounds the score.
      if (entry.scrollDriven) for (const d of found) if (!d.scrollDriven) { d.scrollDriven = true; d.message += ` The animation is scroll-driven (${entry.style['animation-timeline']}): it moves the boxes as the page scrolls, which is not input for CLS, and as often as the page is scrolled.`; }
      if (complete && found.length && block && options.viewport.height && !entry.scrollDriven) {
        const frames = [...states].sort((a, b) => a.offset - b.offset);
        if (!frames.length || frames[0].offset > 0) frames.unshift({ offset: 0, sizes });
        if (frames.at(-1)!.offset < 1) frames.push({ offset: 1, sizes });
        const shared = found[0];
        const regionOf = (d: any) => d.regionConstraints ?? d.region?.constraints;
        const p = sample(entry.region);
        let perIteration = 0, ok = true;
        for (let i = 0; i + 1 < frames.length; i++) { const b = sweptBound(frames[i].sizes, frames[i + 1].sizes, p); if (!b) { ok = false; break; } perIteration += b.impact * b.distance; }
        // A normal-direction repeat jumps from the last keyframe back to the first in one frame; the start jumps from
        // the base layout to the first keyframe.
        const jump = (a: SizeRow[], b: SizeRow[]) => shiftScoreBound(a, b, () => true, p);
        const seconds = (/^(\d+(?:\.\d+)?|\.\d+)(m?s)$/.exec(String(entry.duration)) ?? []);
        const duration = seconds[2] === 'ms' ? Number(seconds[1]) / 1000 : Number(seconds[1]);
        const count = entry.count === 'infinite' ? Infinity : Number(entry.count);
        if (ok && duration > 0 && count > 0) {
          // A session window is shorter than 5 s but can start anywhere in an iteration, and frames land a little after
          // the times they show: each part of an iteration (a keyframe interval, the wrap back to the first keyframe) can
          // fall in one window up to floor(5 / duration) + 2 times (premise: a frame is less than one iteration late;
          // measured with tools/shift-eval: 10 jumps of two-per-iteration steps at 1 s, 9 at 1.25 s). A fractional count
          // can end anywhere in its last iteration, so it counts whole.
          const repeats = Math.floor(5 / duration) + 2, whole = Math.ceil(count);
          const iterations = Math.min(whole, repeats);
          const wraps = ['normal', 'reverse'].includes(entry.direction) ? Math.min(Math.max(0, whole - 1), repeats) : 0;
          // The start: with no delay (or a negative one) the first frame drawn is already inside the animation, and a
          // backwards fill shows the first keyframe during the delay; only a positive delay without it draws the box's own
          // layout first and then jumps to the first keyframe.
          // A delay that is not a plain time (calc(), var()) may be positive: count it as one, which only adds the jump.
          const delayTime = /^\s*(-?(?:\d+(?:\.\d+)?|\.\d+))(m?s)\s*$/.exec(String(entry.delay ?? '0s'));
          const delayed = (delayTime ? Number(delayTime[1]) > 0 : String(entry.delay ?? '0').trim() !== '0') && !['backwards', 'both'].includes(entry.fill);
          const startJump = delayed ? (jump(sizes, frames[0].sizes) ?? 0) : 0, wrapJump = wraps ? (jump(frames.at(-1)!.sizes, frames[0].sizes) ?? 0) : 0;
          // A finite animation ends by jumping back to the box's own layout, unless a forwards fill keeps the last frame. Where it ends depends on the direction and a fractional
          // count, so the largest jump back from any frame bounds it.
          const endJump = count === Infinity || ['forwards', 'both'].includes(entry.fill) ? 0 : Math.max(0, ...frames.map(f => jump(f.sizes, sizes) ?? 0));
          const windowBound = perIteration * iterations + wraps * wrapJump + startJump + endJump;
          for (const d of found) d.scoreBound = { window: windowBound, perIteration, iterations, ...(startJump ? { startJump } : {}), ...(endJump ? { endJump } : {}), viewport: { width: number(p.x), height: number(p.y) }, assumes: 'boxes move monotonically between keyframes and the easing extremes; a frame is less than one iteration late' };
        }
      }
    }
  }
  // A sticky box that cannot stick: its containing block (the parent's content box) ends at or before its own bottom,
  // so there is no scroll range in which it stays at top: 0 (a sticky header wrapped in a box of its own height).
  if (block && relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.sticky?.parent && row.origin && row.block)) {
    const parent = geometry.find(other => other.path === row.sticky!.parent && other.origin && other.contentBlockSize && intersect(other.region, row.region));
    if (!parent || layoutWarnings.some(w => w.code === 'W_LAYOUT_STICKY_INERT' && w.path === row.path)) continue;
    const room = diff(sum(sum(parent.origin!.block, parent.content!.top), parent.contentBlockSize!), sum(row.origin!.block, row.block!));
    const shared = intersect(row.region, parent.region);
    if (!shared || clip(shared, room, true)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_STICKY_INERT', severity: 'warning', box: row.box.label, path: row.path, parent: parent.box.label,
      message: `${row.box.label} is position: sticky, but its parent ${parent.box.label} ends at its bottom: it scrolls away like a static box. Make it a child of the scrolling content (or give the parent the height it should stick across)`, ...ranges(shared) });
  }
  // An img whose srcset has width descriptors picks its file by the sizes attribute's width (× the pixel ratio): a
  // sizes width below the width the image is laid out at selects a file too small for its box (a blurry image).
  // sizes is evaluated like the layout: its media conditions split the region, its lengths are viewport-affine.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of sizes) {
    const box = boxes.find(b => b.path === row.path);
    const facts = box?.tag === 'img' ? box.imageSize : null;
    if (!facts || typeof facts.srcset !== 'string' || !/\d+w\s*(?:,|$)/.test(facts.srcset) || !row.$shown?.region) continue;
    // No sizes attribute: the browser sizes the w-descriptor candidates for 100vw. Where the image is laid out at most
    // half the viewport wide, it downloads a file at least twice as wide as it shows (at every device pixel ratio).
    if (facts.sizes === undefined) {
      const wide = clip(row.$shown.region, diff(width, times(row.$shown.inline, q(2))));
      if (wide && !layoutWarnings.some(w => w.code === 'W_LAYOUT_SIZES_MISSING' && w.path === row.path)) {
        const p = sample(wide);
        layoutWarnings.push({ code: 'W_LAYOUT_SIZES_MISSING', severity: 'warning', box: row.box, path: row.path, srcset: facts.srcset,
          message: `${row.box} has a srcset with width descriptors but no sizes attribute, so the browser assumes 100vw: at viewport ${number(p.x)}px it is laid out ${number(evaluate(row.$shown.inline, p))}px wide and downloads a file for ${number(p.x)}px. Add sizes (for this layout, the width it takes at each breakpoint)`, ...ranges(wide) });
      }
      continue;
    }
    if (facts.sizes === 'dynamic' || /^\s*auto\b/i.test(facts.sizes)) continue;
    const entries = []; let depth = 0, start = 0;
    for (let i = 0; i <= facts.sizes.length; i++) { const c = facts.sizes[i]; if (c === '(') depth++; else if (c === ')') depth--; else if ((c === ',' && depth === 0) || i === facts.sizes.length) { entries.push(facts.sizes.slice(start, i).trim()); start = i + 1; } }
    let pending = [{ region: row.$shown.region }], findings = [];
    try {
      for (const entry of entries.filter(Boolean)) {
        const m = /^(\(.*\))\s+(\S.*)$/.exec(entry);
        const [media, len] = m ? [m[1], m[2]] : [null, entry];
        const next = [];
        for (const piece of pending) {
          let yes = [piece.region], no = [];
          if (media) {
            // Split by every atom, then classify each piece at a sample point (as the cascade does).
            const compiled = context(parseCondition(media, 'media'), []);
            let parts = [piece.region];
            for (const atom of compiled.groups.flat()) parts = parts.flatMap(r => { const p = partition(r, atom.slack, atom.relation); return [...p.yes, ...p.no]; });
            const holds = (r: Region) => { const p = sample(r); return compiled.groups.some((group: { slack: Expression; relation: string }[]) => group.every((atom: { slack: Expression; relation: string }) => compare(cmp(evaluate(atom.slack, p), zero), atom.relation))); };
            yes = parts.filter(holds); no = parts.filter(r => !holds(r));
          }
          for (const r of yes) for (const L of lengthPieces(len, null, r, {})) { const short = clip(L.region, diff(row.$shown.inline, L.value), true); if (short) findings.push({ region: short, L: L.value }); }
          next.push(...no.map(region => ({ region })));
        }
        pending = next;
        if (!pending.length) break;
      }
    } catch { continue; }
    for (const { region: short, L } of findings.slice(0, 8)) { const p = sample(short);
    if (layoutWarnings.filter(w => w.code === 'W_LAYOUT_SIZES_SMALL' && w.path === row.path).length >= 8) break;
    layoutWarnings.push({ code: 'W_LAYOUT_SIZES_SMALL', severity: 'warning', box: row.box, path: row.path, sizes: facts.sizes,
      message: `${row.box} is laid out ${number(evaluate(row.$shown.inline, p))}px wide at viewport ${number(p.x)}px but its sizes attribute says ${number(evaluate(L, p))}px: the browser picks a srcset file for the smaller width, so the image is upscaled (blurry). Make sizes match the layout width`, ...ranges(short) }); }
  }
  // A list item's outside marker is drawn before its start edge (left in ltr): where that edge is at the viewport's left
  // edge, the whole marker lies outside and is not seen (measured). Under a clipping ancestor positions are not
  // tracked, and a small gap that cuts the marker in part depends on the font: neither is reported.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.outsideMarker && (row.origin ?? row.clipOrigin) && !row.box.pseudo)) {
    if (layoutWarnings.some(w => w.code === 'W_LAYOUT_MARKER_HIDDEN' && w.path === row.path)) continue;
    // (Under a clipping ancestor a row keeps its position as clipOrigin.)
    const at = (r: Row) => r.origin ?? r.clipOrigin;
    // An overflow-x: clip ancestor (it never scrolls, so positions under it are exact) cuts the marker at its padding
    // edge; hidden/auto/scroll ancestors may be scrolled and are not judged.
    const ancestors = geometry.filter(other => other.path !== row.path && row.path.startsWith(other.path + '/') && other.overflow !== 'visible' && intersect(other.region, row.region));
    if (ancestors.some(other => !other.clipAxes?.inline)) continue;
    const clipper = ancestors.sort((a, b) => b.path.length - a.path.length)[0];
    if (clipper && !at(clipper)) continue;
    const edge = clipper ? sum(at(clipper)!.inline, scalar(clipper.borders?.left ?? zero)) : scalar(0);
    const hidden = clip((clipper ? intersect(row.region, clipper.region) : row.region)!, diff(edge, at(row)!.inline));
    if (!hidden) continue;
    const p = sample(hidden);
    layoutWarnings.push({ code: 'W_LAYOUT_MARKER_HIDDEN', severity: 'warning', box: row.box.label, path: row.path, marker: row.outsideMarker, ...(clipper ? { clippedBy: clipper.box.label } : {}),
      message: `${row.box.label}'s ${row.outsideMarker} marker is drawn outside it, before its left edge, which is at ${clipper ? `the start of ${clipper.box.label} (overflow ${clipper.overflowValue})` : 'the left edge of the viewport'} at viewport ${number(p.x)}px: the marker is not seen. Give the list padding-inline-start (or list-style-position: inside)`, ...ranges(hidden) });
  }
  // An image laid out wider than its widest file: the file's natural width (a single src whose size is known), or the
  // largest w descriptor of its srcset. The browser upscales it — blurry even at a device pixel ratio of 1.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of sizes) {
    const box = boxes.find(b => b.path === row.path), facts = box?.tag === 'img' ? box.imageSize : null;
    if (!facts || !row.$shown?.region || box!.pseudo || layoutWarnings.some(w => w.code === 'W_LAYOUT_IMAGE_UPSCALED' && w.path === row.path)) continue;
    const parent = boxes.find(b => (b.children ?? []).includes(box!));
    if (parent?.tag === 'picture' && (parent.children ?? []).some(c => c.tag === 'source')) continue;
    let widest, from;
    if (typeof facts.srcset === 'string' && facts.srcset !== 'dynamic' && /\d+w\s*(?:,|$)/.test(facts.srcset)) {
      const ws = facts.srcset.split(',').map((part: string) => /\s(\d+)w\s*$/.exec(part.trim())?.[1]).filter(Boolean).map(Number);
      if (ws.length) { widest = Math.max(...ws); from = `its largest srcset candidate is ${widest}w`; }
    } else if (facts.srcset === undefined && typeof facts.src === 'string' && options.images?.[facts.src]?.width) {
      widest = options.images[facts.src].width; from = `${facts.src} is ${widest}px wide`;
    }
    if (!widest) continue;
    const over = clip(row.$shown.region, diff(row.$shown.inline, scalar(widest)), true);
    if (!over) continue;
    const p = sample(over);
    layoutWarnings.push({ code: 'W_LAYOUT_IMAGE_UPSCALED', severity: 'warning', box: row.box, path: row.path, naturalWidth: widest,
      message: `${row.box} is laid out ${number(evaluate(row.$shown.inline, p))}px wide at viewport ${number(p.x)}px, but ${from}: the browser upscales it, so it looks blurry even at 1x. Cap it (max-width: ${widest}px) or add a wider file`, ...ranges(over) });
  }
  // object-fit: fill (the initial value) scales an img's picture to its content box on each axis: a box whose ratio
  // differs from the picture's (by more than 2%) draws it stretched. Boxes with padding or borders are not judged.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.imageRatio && !row.imageRatio.follows && row.paint?.objectFit === 'fill' && row.inline && row.block && !row.box.pseudo)) {
    if (layoutWarnings.some(w => w.code === 'W_LAYOUT_IMAGE_DISTORTED' && w.path === row.path)) continue;
    if ((['left', 'right', 'top', 'bottom'] as (keyof Sides)[]).some(side => cmp(row.borders?.[side] ?? zero, zero) !== 0) || !isZero(row.content!.left) || !isZero(row.content!.top)) continue;
    const { width: w, height: h } = row.imageRatio!;
    // inline·h vs block·w: wider when inline·h·50 > block·w·51, taller when inline·h·51 < block·w·50.
    const wide = clip(row.region, diff(times(row.inline!, q(String(h * 50))), times(row.block!, q(String(w * 51)))), true);
    const tall = clip(row.region, diff(times(row.block!, q(String(w * 50))), times(row.inline!, q(String(h * 51)))), true);
    for (const [found, way] of [[wide, 'wider'], [tall, 'taller']] as [Region | null, string][]) {
      if (!found) continue;
      const p = sample(found), iw = number(evaluate(row.inline!, p)), ih = number(evaluate(row.block!, p));
      layoutWarnings.push({ code: 'W_LAYOUT_IMAGE_DISTORTED', severity: 'warning', box: row.box.label, path: row.path, natural: `${w}/${h}`, basis: row.imageRatio!.basis, stretched: way,
        message: `${row.box.label} is drawn ${iw}×${ih}px at viewport ${number(p.x)}px, but its picture is ${w}×${h} (${row.imageRatio!.basis === 'file' ? 'the file' : 'its width/height attributes'}): object-fit: fill stretches it ${way}. Use object-fit: cover (or contain), or let one size be auto`, ...ranges(found) });
    }
  }
  // A grid whose columns are all px tracks does not shrink: where they (and the gaps) are wider than the container
  // (the inline E_LAYOUT_TRACKS), the fix is flexible tracks.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.fixedTracks)) {
    const failed: any = diagnostics.find((d: any) => d.code === 'E_LAYOUT_TRACKS' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_FIXED_TRACKS' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_FIXED_TRACKS', severity: 'warning', box: row.box.label, path: row.path, columns: row.fixedTracks,
      message: `${row.box.label} has grid-template-columns: ${row.fixedTracks}, only fixed px tracks, so it cannot shrink below their sum and overflows narrower containers. Use flexible tracks: repeat(N, minmax(0, 1fr)), or fewer columns under a media or container query`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // Wrapping text with overflow-wrap: normal breaks only between words: its minimum width is its longest word (a
  // URL, a long compound). Where that does not fit (the inline E_LAYOUT_CONTENT), say so.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.wrapsByWords)) {
    const failed: any = diagnostics.find((d: any) => d.code === 'E_LAYOUT_CONTENT' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_LONG_WORD' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_LONG_WORD', severity: 'warning', box: row.box.label, path: row.path,
      message: `${row.box.label} wraps only between words (overflow-wrap: normal), and its longest word is wider than the box: it sticks out. Use overflow-wrap: anywhere (or break-word) for URLs and long words`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // An img (or video) sized by its width attribute with no CSS width or max-width keeps that px width in a narrower
  // container: the inline overflow is explained by the missing max-width: 100%.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.widthFromAttribute)) {
    const failed: Finding | undefined = diagnostics.find((d: any) => d.code === 'E_LAYOUT_ITEM_SIZE' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_MEDIA_NO_MAX' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_MEDIA_NO_MAX', severity: 'warning', box: row.box.label, path: row.path, width: row.widthFromAttribute,
      message: `${row.box.label} takes its width from its width="${row.widthFromAttribute}" attribute and no CSS width or max-width limits it, so it is wider than its container. Add max-width: 100% (with height: auto to keep its ratio)`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // width: 100% is the whole area; a px start margin then pushes the box out of it (stretching, width: auto, would
  // have subtracted the margins). Explains the inline E_LAYOUT_ITEM_SIZE.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.fullWidthMargins?.length)) {
    const failed = diagnostics.find((d: any) => d.code === 'E_LAYOUT_ITEM_SIZE' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_FULL_WIDTH_MARGIN' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_FULL_WIDTH_MARGIN', severity: 'warning', box: row.box.label, path: row.path, properties: row.fullWidthMargins,
      message: `${row.box.label} has width: 100% and ${row.fullWidthMargins!.join(', ')}; the 100% is the whole area, so the margin pushes the box out of it. Drop width: 100% (a grid or flex item stretches to the area less its margins) or use calc(100% - the margins)`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // width: 100% under box-sizing: content-box is the content width: the padding and border come on top, so the box
  // is wider than its container (the content-box pitfall, the default for most boxes and for text inputs).
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of geometry.filter(row => row.contentBoxFull?.length)) {
    const failed: Finding | undefined = diagnostics.find((d: Finding) => d.code === 'E_LAYOUT_ITEM_SIZE' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_CONTENT_BOX_FULL' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_CONTENT_BOX_FULL', severity: 'warning', box: row.box.label, path: row.path, properties: row.contentBoxFull,
      message: `${row.box.label} is width: 100% with box-sizing: content-box, so its ${row.contentBoxFull!.join(', ')} come on top of the container's width and it overflows. Use box-sizing: border-box (or width: auto in a grid or flex parent)`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // A vw width is a share of the whole viewport, the classic scrollbar included: on a scrolling page it is wider
  // than the space beside the scrollbar (100vw → a horizontal scrollbar). Explains the inline E_LAYOUT_ITEM_SIZE.
  if (relayout === undefined && !options.$animationFrame && !options.$slideVariant && scrollbarProfile?.inlineSize! > 0) for (const row of geometry.filter(row => row.vwInline)) {
    const failed: Finding | undefined = diagnostics.find((d: Finding) => d.code === 'E_LAYOUT_ITEM_SIZE' && d.path === row.path && d.axis === 'inline');
    if (!failed || layoutWarnings.some(w => w.code === 'W_LAYOUT_VW_SCROLLBAR' && w.path === row.path)) continue;
    layoutWarnings.push({ code: 'W_LAYOUT_VW_SCROLLBAR', severity: 'warning', box: row.box.label, path: row.path, width: row.vwInline, scrollbar: scrollbarProfile!.inlineSize,
      message: `${row.box.label} is width: ${row.vwInline}, and vw includes the ${scrollbarProfile!.inlineSize}px classic scrollbar of the scrolling page: it is wider than the page beside the scrollbar, which scrolls sideways. Use 100% (or width: auto in a grid or flex parent)`, range: failed.range, ...(failed.heightRange ? { heightRange: failed.heightRange } : {}) });
  }
  // A lazily loaded image in the initial viewport (its layout top above the viewport height somewhere, at the
  // initial scroll position): it starts loading only after layout, later than an eager one, which delays the largest
  // contentful paint when it is the hero image. Reported as a warning with the region where it is visible.
  if (block && options.viewport.height && relayout === undefined && !options.$animationFrame && !options.$slideVariant) for (const row of sizes) {
    const box = boxes.find(b => b.path === row.path);
    if (box?.tag !== 'img' || box.imageSize?.loading !== 'lazy' || !row.$shown?.origin || !row.$shown.block || layoutWarnings.some(w => w.code === 'W_LAYOUT_LAZY_IN_VIEWPORT' && w.path === row.path)) continue;
    const top = row.$shown.origin.block, bottom = sum(top, row.$shown.block), left = row.$shown.origin.inline;
    // Visible: top < H, bottom > 0 and left < W.
    let visible = clip(row.$shown.region, diff(height, top), true);
    visible = visible && clip(visible, bottom, true);
    visible = visible && clip(visible, diff(width, left), true);
    if (!visible) continue;
    const p = sample(visible);
    layoutWarnings.push({ code: 'W_LAYOUT_LAZY_IN_VIEWPORT', severity: 'warning', box: row.box, path: row.path,
      message: `${row.box} has loading="lazy" but is in the initial viewport (top ${number(evaluate(top, p))}px at viewport ${number(p.x)}px × ${number(p.y)}px): it loads later than an eager image; drop loading="lazy" for images above the fold (and consider fetchpriority="high" for the largest one)`, ...ranges(visible) });
  }
  // Carousels (the WAI-ARIA pattern: aria-roledescription="carousel" with "slide" descendants): with each slide shown
  // in turn, nothing outside the slides may move, or switching slides is a layout shift (slides of different heights
  // move the content below; measured). The shown slide is the one without the hidden attribute, or the one carrying
  // a class no other slide has; each variant moves that marker to another slide.
  if (pristine && relayout === undefined && !options.$animationFrame && !options.$slideVariant && !diagnostics.some((d: any) => d.severity === 'unknown')) {
    const role = (box: Box, name: string) => String(box.aria?.['aria-roledescription'] ?? '').trim().toLowerCase() === name;
    const carousels = []; (function walk(box) { if (role(box, 'carousel')) carousels.push(box); for (const child of box.children ?? []) walk(child); })(root);
    for (const carousel of carousels.slice(0, 8)) {
      const slides: any[] = []; (function walk(box) { for (const child of box.children ?? []) { if (role(child, 'slide')) slides.push(child); else if (!role(child, 'carousel')) walk(child); } })(carousel);
      if (slides.length < 2) continue;
      const fail = (message: string) => diagnostics.push({ code: 'U_LAYOUT_CAROUSEL_SHIFT', severity: 'unknown', message: `${carousel.label}: ${message}`, box: carousel.label, path: carousel.path });
      const shownByHidden = slides.filter(slide => slide.hiddenAttr !== true);
      // A state class (active, is-current, selected, show, …) that exactly one slide carries marks the shown slide.
      const stateClass = /(?:^|[-_])(?:active|current|selected|show|shown|visible|open)$/i;
      const unique = slides.map(slide => slide.classes.filter((c: any) => stateClass.test(c) && !slides.some(other => other !== slide && other.classes.includes(c))));
      let marker;
      if (slides.some(slide => slide.hiddenAttr === 'dynamic' || slide.hiddenAttr === 'until-found' || [...slide.classes].some(c => c === 'dynamic'))) { fail('a slide with a dynamic hidden attribute or class is not enumerated'); continue; }
      if (shownByHidden.length === 1) marker = { kind: 'hidden' };
      else if (unique.filter(list => list.length).length === 1) marker = { kind: 'class', name: unique.find(list => list.length)[0], from: slides[unique.findIndex(list => list.length)].path };
      else if (shownByHidden.length !== slides.length) { fail('the shown slide is not identified (one slide without hidden, or one with a state class such as active that no other slide has)'); continue; }
      else marker = null; // every slide shown at once (a scrolling track): switching does not change the layout
      if (!marker) continue;
      const inSlide = (path: string) => slides.some(slide => path === slide.path || path.startsWith(slide.path + '/'));
      const variants = [];
      for (const target of slides.slice(0, 16)) {
        const copy = structuredClone(pristine);
        const find = (box: Box, path: any): any => box.path === path ? box : (box.children ?? []).map((child): any => find(child, path)).find(Boolean);
        const list = slides.map(slide => find(copy, slide.path));
        if (marker.kind === 'hidden') list.forEach(slide => { if (slide.path === target.path) delete slide.hiddenAttr; else slide.hiddenAttr = true; });
        else list.forEach(slide => { slide.classes = slide.classes.filter((c: any) => c !== marker.name); if (slide.path === target.path) slide.classes.push(marker.name); });
        variants.push({ target, report: relayoutTree(copy, { ...options, $slideVariant: true }, scrollbarProfile, budget, inlineSheets, [], preferences) });
      }
      const failed = variants.find(v => hasUnknown(v.report.diagnostics));
      if (failed) { fail(`its layout with ${failed.target.label} shown is not decided (${failed.report.diagnostics.find((d: any) => d.severity === 'unknown')?.message ?? 'unknown'})`); continue; }
      const first = variants[0];
      for (const variant of variants.slice(1)) {
        const result = layoutStartMoves(first.report.sizes, variant.report.sizes, (row: Row) => !inSlide(row.path));
        if (result.undecided) { fail(`${result.undecided.box} has no layout rectangle to compare across slides`); break; }
        for (const move of result.moves!) diagnostics.push({ code: 'E_LAYOUT_CAROUSEL_SHIFT', severity: 'error', box: move.row.box, path: move.row.path, carousel: carousel.label, carouselPath: carousel.path, from: first.target.label, to: variant.target.label, field: move.field, delta: exact(move.delta),
          ...(() => { const bound = block ? shiftScoreBound(first.report.sizes, variant.report.sizes, (row: Row) => !inSlide(row.path), move.v) : null; return bound !== null ? { scoreBound: bound } : {}; })(),
          message: `Switching ${carousel.label} from ${first.target.label} to ${variant.target.label} moves ${move.row.box} (${move.field} by ${number(move.delta)}px at viewport ${number(move.v.x)}px${block ? ` × ${number(move.v.y)}px` : ''}): slides of different sizes shift the page. Give the slide area a fixed height or aspect-ratio, or stack the slides in one grid cell`, ...ranges(move.shared) });
        if (result.moves!.length) break;
      }
    }
  }
  // A picture source that is never the selected one in the checked range: an earlier source's media covers every
  // width where its own matches (the first matching source wins), or its media never matches. Its files are dead.
  if (!diagnostics.some((d: any) => d.severity === 'unknown')) for (const use of sourceUse.values()) use.sources.forEach((source: any, i: number) => {
    if (use.chosen.has(i)) return;
    const media = source.facts.media ?? 'all', earlier = use.sources.slice(0, i).map((s: any) => s.facts.media ?? 'all');
    layoutWarnings.push({ code: 'W_LAYOUT_SOURCE_SHADOWED', severity: 'warning', box: use.box.label, path: use.box.path, source: i, media, srcset: source.facts.srcset,
      message: use.active.has(i)
        ? `<source media="${media}"> (source ${i + 1}) of ${use.box.label}'s picture is never used: wherever it matches, an earlier source (${earlier.join(', ')}) matches too, and the first match wins. Order the sources from the most specific media to the least`
        : `<source media="${media}"> (source ${i + 1}) of ${use.box.label}'s picture never matches in the checked viewport range, so it is never used` });
  });
  // A container query that matches no element anywhere in the checked range: no ancestor is a query container (of
  // that name), or the containers it finds are never that size. Its rules never apply.
  {
    const byRule = new Map();
    for (const f of queryFacts) {
      const key = `${f.condition.css?.file}:${f.condition.css?.line}:${f.condition.params}`;
      if (!byRule.has(key)) byRule.set(key, []);
      byRule.get(key).push(f);
    }
    for (const facts of byRule.values()) {
      if (facts.some((f: { condition: RuleContext; target: string | undefined; box: string; matched: boolean; region: Region }) => f.matched) || diagnostics.some((d: Finding) => d.severity === 'unknown')) continue;
      const { condition } = facts[0], targets = [...new Set(facts.map((f: { condition: RuleContext; target: string | undefined; box: string; matched: boolean; region: Region }) => f.target).filter(Boolean))], boxes = [...new Set(facts.map((f: any) => f.box))];
      const why = !targets.length ? (condition.name ? `no ancestor of ${boxes.join(', ')} has container-name: ${condition.name}` : `no ancestor of ${boxes.join(', ')} has a container-type`) : `its container ${targets.join(', ')} is never that size in the checked viewport range`;
      layoutWarnings.push({ code: 'W_CSS_CONTAINER_QUERY_NEVER', severity: 'warning', box: boxes[0] as any, boxes, query: condition.params, ...(condition.name ? { name: condition.name } : {}), reason: targets.length ? 'size' : 'no-container',
        ...(condition.css ? { css: condition.css } : {}),
        message: `@container ${condition.params} never matches: ${why}, so its rules never apply${targets.length ? '' : ` (give an ancestor container-type: inline-size${condition.name ? ` and container-name: ${condition.name}` : ''})`}` });
    }
  }
  // A fragment (pageContent) has no html or body element (a body root has no html): the rules whose subject is one
  // are not applied (inheritance from them comes only through options.ancestors).
  const pageRuleSelectors = root.pageContent && !(options.ancestors ?? []).length ? [...new Set(rules.flatMap((rule: Rule) => (rule.selectors ?? [])
    .filter((selector: Selector) => (selector.parts ?? []).some((part) => (part.kind === 'tag' && (part.value === 'html' || (part.value === 'body' && root.tag !== 'body'))) || part.kind === 'root')).map((selector: Selector) => String(selector.source).replace(/\s+/g, ' ').trim())))] : [];
  const status = reportStatus(diagnostics);
  // The custom properties the component reads from the body, and where there are placeholders, those set at the body and
  // those set between the body and each
  // (ADR 0031). A value that differs between the pieces laid out is not known (false).
  const bodyPath = [...inheritedContext.values()].find((x: any) => x.tag === 'body')?.path;
  const customAt = (path: string, name: string) => {
    const found = [...customContext.get(path)?.values() ?? []].map(environment => customValue(environment, name));
    return { value: found.length && found.every(x => x.value === found[0].value) ? found[0].value : false, reads: [...new Set(found.flatMap(x => x.reads))].sort() };
  };
  const placed = customContext.size < 2 ? [] : [...customContext].map(([path, environments]) => ({ path, custom: Object.fromEntries([...new Set([...environments.values()].flatMap(e => path === bodyPath ? e.bodyNames() : e.names()))].sort().map(name => [name, customAt(path, name)])) }));
  const report = { version: 1, ok: status === 'verified', status, component, ...(authoredHosts ? { hosts: authoredHosts } : {}),
    scope: { axis: block ? 'both' : 'inline', viewport: { ...projection(initial, 'x'), ...(block ? { height: options.viewport.height ? projection(initial, 'y') : null } : {}) }, hostInset: options.hostInset ?? 0, ...(block ? { hostBlockInset: options.hostBlockInset ?? 0 } : {}), closedCSS: true, browserRounding: false, blockSizing: block },
    assumptions: ['The supplied CSS is the complete author cascade and the selected root has no external query-container ancestors; host provides the declared containing sizes without unmodeled scrollbar gutters.',
      'Each minInlineSize/minBlockSize is a trusted sufficient content-size bound; intrinsicBlockSize is a trusted exact auto-height profile for the permitted content/fonts.',
      'Only horizontal-tb/ltr in-flow and explicitly sized local absolute geometry is checked; ink overflow and browser pixel rounding are outside the contract.',
      ...(trustedImageAttributes.size ? [`trustImageAttributes: the width/height attributes of ${[...trustedImageAttributes].slice(0, 3).join(', ')}${trustedImageAttributes.size > 3 ? ` and ${trustedImageAttributes.size - 3} more` : ''} are taken as their files' sizes (the layout before the files load); a file of another ratio changes the height when it loads.`] : []),
      ...(pageRuleSelectors.length ? [`A fragment is checked as the content of a body with no margin under the UA's html (overflow visible: the viewport scrolls past the fragment); the stylesheet's html/body rules (${pageRuleSelectors.slice(0, 3).join(', ')}${pageRuleSelectors.length > 3 ? ` and ${pageRuleSelectors.length - 3} more` : ''}) are not applied to it: pass the whole document to apply them.`] : []),
      ...(rules.some((rule)=>rule.declarations.some((d: any)=>d.expression || d.pending)) ? ['Custom properties are unregistered; unknown external inheritance and cycles through fallback references prevent verification when used by geometry.'] : [])],
    styleSources: styleSources.map(({ kind, file }) => ({ kind, file })), diagnostics, policies, checks, sizes, queries, subgrids,
    ...(options.reportHiddenBoxes ? {hiddenBoxes} : {}),
    ...(boxes.some(box=>placeholderTags.has(box.tag)) ? {placeholderRules:placeholderRules(rules,boxes)} : {}),
    ...(inheritedContext.size ? {inheritedContext:[...inheritedContext.values()].map((entry: any) => { const custom = placed.find(x => x.path === entry.path)?.custom; return custom && Object.keys(custom).length ? { ...entry, custom } : entry; })} : {}),
    ...(placement ? {placement} : {}),
    ...(inheritedReads.size ? {inheritedReads:Object.fromEntries([...inheritedReads].sort(([a], [b]) => a < b ? -1 : 1).map(([name, layout]) => [name, { value: customAt(bodyPath, name).value, layout }]))} : {}),
    ...(paintContext.size ? {paintContext:[...paintContext.values()], paintCanvas: uaDefaultColors ? 'default' : null} : {}),
    elements:boxes.map(({path,tag,id,classes,owner,targets,targetIdentity})=>({path,tag,...(id ? {id} : {}),classes,owner,...(targets?.length ? {targets} : {}),...(targetIdentity ? {targetIdentity} : {})})),
    ...(boxes.some(box=>box.layoutContracts?.length) ? {layoutBindings:boxes.flatMap(box=>(box.layoutContracts ?? []).map((declaration: any)=>({path:box.path,declaration})))} : {}),
    ...(geometry.some(row => row.bounds) ? { inlineBounds: geometry.filter(row => row.bounds).flatMap(row => row.bounds.map((piece: any) => ({ box: row.box.label, path: row.path, ...ranges(piece.region), ...(block ? { regionConstraints: serialize(piece.region).constraints } : {}),
      ...Object.fromEntries(['outer', 'inner'].map(key => [key, piece[key] ? { inlineStart: affine(piece[key].origin.inline), blockStart: affine(piece[key].origin.block), inlineSize: affine(piece[key].inline), blockSize: affine(piece[key].block) } : null])) }))) } : {}),
    ...(scrollbars.length ? {scrollbars} : {}), ...(invalidSubstitutions.length ? {invalidSubstitutions} : {}), ...(layoutWarnings.length ? { layoutWarnings } : {}), ...(pageScroll ? { pageScroll } : {}), ...(transitionSizes.length ? { transitionSizes } : {}), ...(options.reportControlStyles ? { controlStyles: [...controlStyles].map(([path, facts]) => ({ path, ...facts })) } : {}), ...(options.reportTextFonts ? { textFonts: [...textFonts].map(([path, facts]) => ({ path, ...facts })) } : {}), ...((options.selectors || options.scope) && !untransformed && relayout === undefined && !options.$animationFrame && !options.$slideVariant ? { selectors: (() => { const usage = options.selectors ? selectorUsage(rules, boxes, options.scope) : { rows: [], warnings: [] }; return options.scope ? { ...usage, warnings: [...usage.warnings, ...selectorScope(rules.filter((rule: Rule) => !(options.reset ?? []).some((sheet: any, i: number) => rule.file === (sheet.file ?? `<reset:${i}>`))), boxes, options.scope).warnings] } : usage; })() } : {}), ...(generatedTexts.length ? { generatedText: generatedTexts } : {}),
    ...(options.accessibility ? { accessibility: { rules: accessibilityRules.filter(accessibilityProfiles[options.accessibility.profile ?? 'all']), profile: options.accessibility.profile ?? 'all', contrast: options.accessibility.contrast ?? 'AA', targetLevel: options.accessibility.targetLevel ?? 'AA', targetSize: options.accessibility.targetSize ?? (options.accessibility.targetLevel === 'AAA' ? 44 : 24), warnings: accessibilityWarnings, exempted: accessibilityExempted, notes: accessibilityNotes } } : {}),
    ...(options.integrity ? { integrity: { rules: ['page-overflow-x', 'container-protrusion', 'text-collision', 'target-undersized', 'clipped-content', 'nested-scroll'], targetSize: options.integrity.targetSize ?? 24, protrusion: options.integrity.protrusion ?? 'all', warnings: integrityWarnings, exempted: integrityExempted } } : {}) };
  Object.defineProperty(report, '$intrinsicDepends', { value: intrinsicDepends });
  Object.defineProperty(report, '$intrinsicTaken', { value: [...intrinsicTaken] });
  Object.defineProperty(report, '$intrinsicWrapped', { value: [...intrinsicWrapped] });
  // Each box's contract selector, for the caller's check of where a text's line count steps between those sizes.
  Object.defineProperty(report, '$contractOf', { value: intrinsicDepends ? Object.fromEntries(boxes.filter(box => box.contractSelector).map(box => [box.path, box.contractSelector])) : {} });
  return report;
}
