// Static counterparts of the box-model rules of `vlmkit check integrity`
// (runtime, DOM + pixels). Each rule is decided over the whole viewport
// domain from the symbolic geometry the engine already proved: border-box
// rectangles that are affine in the viewport, the regions they hold in, and
// the obligations a box contract waived. Opt-in through `options.integrity`.
//
//   page-overflow-x      → E_LAYOUT_PAGE_OVERFLOW   a box's right edge passes the viewport
//   container-protrusion → E_LAYOUT_PROTRUSION      a child leaves its parent's padding box
//   text-collision       → E_LAYOUT_TEXT_COLLISION  two texts cross where both show
//   target-undersized    → E_LAYOUT_TARGET_SIZE     a button/link is smaller than the target size
//   clipped-content      → W_LAYOUT_CLIPPED         a waived overflow is cut by hidden/clip (warning)
//   nested-scroll        → W_LAYOUT_NESTED_SCROLL   a scrolling box inside a scrolling box (warning)
//
// Boxes without a proved rectangle (inside a clipping or scrolling ancestor,
// or where positions are not modeled) are outside the positional rules, as in
// the browser, where clipped content cannot reach the page edge.
import { q, exact, number } from './linear.ts';
import { scalar, width, sum, diff, times, evaluate, sample, clip, partition, span, spansApart, spanIndex } from './region.ts';
import { paintOrder, opaqueBackground, isAncestor } from './paint-order.ts';
import type {Row, Finding} from './types.ts';
import type {Region, Expression} from './region.ts';
import type { Constraint } from './region.ts';
import type { Cover } from './types.ts';
import type { Paint } from './types.ts';

export function intersect(a: Region, b: Region): Region | null {
  let region: Region | null = a;
  for (const constraint of b.constraints) { region = region && clip(region, constraint.slack, constraint.strict); if (!region) return null; }
  return region;
}
/** The parts of a region in each of which every row holds throughout or not at all. */
export function cellsOf(region: Region, rows: readonly Row[]): Region[] {
  let cells = [region];
  for (const other of new Set(rows.map(row => row.region))) if (other !== region) cells = cells.flatMap(cell => { const shared = intersect(cell, other); return shared ? [shared, ...subtract(cell, other)] : [cell]; });
  return cells;
}
const negate = (constraint: Constraint) => ({ slack: times(constraint.slack, q(-1)), strict: !constraint.strict });
/** region \ cut, as convex pieces. */
export function subtract(region: Region, cut: any): Region[] {
  if (!intersect(region, cut)) return [region];
  const pieces = [];
  let rest: any = region;
  for (const constraint of cut.constraints) {
    const outside = negate(constraint), piece = rest && clip(rest, outside.slack, outside.strict);
    if (piece) pieces.push(piece);
    rest = rest && clip(rest, constraint.slack, constraint.strict);
    if (!rest) break;
  }
  return pieces;
}
const below = (region: Region | null, value: Expression, limit: Expression) => region && clip(region, diff(limit, value), true); // value < limit
const right = (row: Row) => sum(row.origin!.inline, row.inline!);
const bottom = (row: Row) => sum(row.origin!.block, row.block!);
const atMost = (region: Region | null, value: Expression, limit: Expression) => region && clip(region, diff(limit, value)); // value <= limit
const box = (row: Row) => ({ inline: [[row.origin!.inline, right(row)]], block: [[row.origin!.block, bottom(row)]], basis: 'border-box' });
const pxValue = (value: string) => /^\d+(?:\.\d+)?px$/.test(String(value)) ? q(String(value).slice(0, -2)) : null;
/** Where a text leaf's first line starts: its content box's top, lowered by a button's centring lead (contentLead). */
export function textTop(row: Row): Expression {
  const top = sum(row.origin!.block, row.content!.top);
  return row.contentLead ? sum(top, row.contentLead) : top;
}
/**
 * Where the glyphs of a text leaf without a font-derived line lie: its content box (text is laid out there, not in the
 * padding or the border). One line (white-space: nowrap, no inline children) at the content box's top that is not
 * aligned elsewhere (centered or end-aligned content, table cells) is one line box tall: the slack below it holds no ink.
 * The inline end is the content box's: the extent of the text inside it is not known.
 */
function contentExtent(row: Row) {
  // (A button's text starts below the content box's top by its centring lead: textTop.)
  const left = sum(row.origin!.inline, row.content!.left), top = textTop(row);
  const end = row.paddingInlineEnd !== undefined ? diff(diff(right(row), scalar(row.borders!.right)), row.paddingInlineEnd) : right(row);
  const lineHeight = pxValue(row.lineHeight!);
  // (A button's text with an unknown centring lead (contentLeadUnknown) may sit anywhere in its content box.)
  const oneLine = row.whiteSpace === 'nowrap' && !row.contentLeadUnknown && !row.box.inline?.length && !row.alignsContent && !['td', 'th'].includes(row.box.tag) && lineHeight;
  const blockEnd = oneLine ? sum(top, scalar(lineHeight)) : row.paddingBlockEnd !== undefined ? diff(diff(bottom(row), scalar(row.borders!.bottom)), row.paddingBlockEnd) : bottom(row);
  const extent = { inline: [[left, end]], block: [[top, blockEnd]], basis: oneLine ? 'line' : 'content-box' };
  // A box that clips its overflow cuts its line to its own box.
  if (oneLine && row.overflow !== 'visible') { const own = box(row); extent.block.push(own.block[0]); }
  return extent;
}
const alignments: Record<string, any> = { start: 0, left: 0, justify: 0, center: 1 / 2, end: 1, right: 1 };
/**
 * Painted extents of a text leaf as [{region, extent}]: the font-derived line,
 * or the border box. A line that does not fit is start-aligned (CSS Text 3
 * §6.1), so text-align applies only where the content box holds the bound;
 * for a domain, strings wider than the box start-align within [start, bound].
 */
function textExtents(row: Row) {
  const contract = row.box.contract, factor = alignments[row.textAlign!];
  // Wrapped lines (kind 'lines') are bounded by the content box.
  if (!contract?.textMetrics || row.contentLeadUnknown || contract.textMetrics.kind === 'lines' || !contract.font || factor === undefined) return [{ region: row.region, extent: row.content ? contentExtent(row) : box(row) }];
  const start = sum(row.origin!.inline, row.content!.left), top = textTop(row);
  const width = scalar(contract.minInlineSize!), block = [[top, sum(top, scalar(contract.font.lineHeight!))]];
  const place = (left: Expression) => {
    const extent = { inline: [[left, sum(left, width)]], block: [...block], basis: 'text' };
    if (row.overflow !== 'visible') { const own = box(row); extent.inline.push(own.inline[0]); extent.block.push(own.block[0]); }
    return extent;
  };
  if (factor === 0) return [{ region: row.region, extent: place(start) }];
  const fits = partition(row.region, diff(row.content!.inline, width), '>=');
  return [...fits.yes.map(region => ({ region, extent: place(sum(start, times(diff(row.content!.inline, width), q(factor)))) })),
    ...fits.no.map(region => ({ region, extent: place(start) }))];
}

export function judgeIntegrity({ geometry, waived }: { geometry: Row[]; waived: Row[] }, { block, targetSize = 24, protrusion = 'all', ranges }: { block: boolean; targetSize?: number; protrusion?: string; ranges: (region: Region) => Partial<Finding> }): any {
  const findings: Finding[] = [], warnings: Finding[] = [], exempted = [];
  const witness = (region: Region) => { const p = sample(region); return { viewport: number(p.x), viewportExact: exact(p.x), ...(block ? { viewportHeight: number(p.y), viewportHeightExact: exact(p.y) } : {}) }; };
  const report = (list: Finding[], code: string, severity: string, message: string, row: Row, region: Region, extra = {}) => list.push({ code, severity, message, box: row.box.label, path: row.path, source: row.box.source, ...ranges(region), witness: witness(region), ...extra });
  const placed = geometry.filter((row: Row) => row.origin && row.block);

  // page-overflow-x: the page scrolls when an unclipped box reaches past the viewport.
  for (const row of placed) {
    const failed = below(row.region, width, right(row));
    if (failed) report(findings, 'E_LAYOUT_PAGE_OVERFLOW', 'error', `${row.box.label} reaches past the viewport, so the page scrolls horizontally`, row, failed, { rule: 'page-overflow-x', amount: number(evaluate(diff(right(row), width), sample(failed))) });
  }

  // container-protrusion: a child's border box leaves its parent's padding box.
  // (Rows of the page laid out with and without the root's scrollbar ($frame, set by the engine's viewportFrames) are
  // different layouts of the same boxes: a box is compared with its parent in the same one.)
  const rowsAt = new Map();
  for (const row of placed) { const list = rowsAt.get(row.path); if (list) list.push(row); else rowsAt.set(row.path, [row]); }
  for (const child of placed) {
    if (child.position === 'absolute') continue; // authored overlay; its containing block is checked separately
    // 'painted': only parents with a border or background, as vlmkit judges visible protrusion.
    const parentPath = child.path.includes('/') ? child.path.slice(0, child.path.lastIndexOf('/')) : null;
    for (const parent of (rowsAt.get(parentPath) ?? []).filter((p: Row) => p.$frame === child.$frame && (protrusion === 'all' || p.painted))) {
      const shared = intersect(child.region, parent.region);
      if (!shared) continue;
      const box = { left: sum(parent.origin.inline, scalar(parent.borders.left)), top: sum(parent.origin.block, scalar(parent.borders.top)),
        right: diff(right(parent), scalar(parent.borders.right)), bottom: diff(bottom(parent), scalar(parent.borders.bottom)) };
      for (const [axis, failed] of [
        ['inline', below(shared, child.origin!.inline, box.left)], ['inline', below(shared, box.right, right(child))],
        // (Past the block end of html or body (pageFlow) is the page scroll: the viewport scrolls to it.)
        ['block', below(shared, child.origin!.block, box.top)], ['block', parent.pageFlow ? null : below(shared, box.bottom, bottom(child))],
      ]) if (failed) { report(findings, 'E_LAYOUT_PROTRUSION', 'error', `${child.box.label} sticks out of its parent ${parent.box.label} on the ${axis} axis`, child, failed as any, { rule: 'container-protrusion', axis, parent: parent.path }); break; }
    }
  }

  // text-collision: the painted text of two leaves overlaps where both stay visible (open intervals: touching is
  // fine). A font-derived text contract (ADR-0010) gives the extent of its single line: the width bound placed by
  // text-align and one line box; a box that clips its overflow cuts it to its padding box. Other text is its content
  // box, one line box tall for a single line (contentExtent). Intervals intersect iff all pairs do (Helly, 1-D).
  // A positioned (absolute) box is an authored overlay: listed as exempted.
  // Paint order: where the upper text sits on a box with an opaque background (itself or an ancestor) that paints above
  // the lower text and holds the upper text's extent, the lower text is covered there, not crossed: that is occlusion
  // (E_A11Y_TEXT_OBSCURED's business when it hides the whole text), listed as exempted.
  const { layer, paintsAbove, paintsOverText } = paintOrder(geometry);
  const within = (path: string, of: string) => path === of || isAncestor(path, of);
  const covers = placed.filter((row: Row) => row.painted && row.paint?.visibility === 'visible' && opaqueBackground(row));
  // Where `cover` holds an extent: its border box contains the extent's first (widest-known) interval on both axes.
  const holds = (region: Region, cover: Row, extent: { inline: Expression[][]; block: Expression[][]; basis: string }) => {
    const [[l, r]] = extent.inline, [[t, b]] = extent.block;
    return atMost(atMost(atMost(atMost(intersect(region, cover.region), cover.origin!.inline, l)!, r, right(cover))!, cover.origin!.block, t)!, b, bottom(cover));
  };
  // Pieces of `region` where an opaque box under `upper` hides `lower`'s text: [{region, cover}].
  const occluded = (region: Region, upper: Row, upperExtent: { inline: Expression[][]; block: Expression[][]; basis: string }, lower: Row) => {
    const out: Cover[] = [];
    let rest = [region];
    for (const cover of covers) {
      if (!within(cover.path, upper.path) || within(cover.path, lower.path)) continue;
      // Its background must paint above the lower text, not only above its box: in-flow block backgrounds paint below
      // all in-flow text of their context (CSS 2 Appendix E, steps 4 and 7; paintsOverText).
      if (!paintsOverText(cover, lower)) continue;
      rest = rest.flatMap(piece => { const hit = holds(piece, cover, upperExtent); if (!hit) return [piece]; out.push({ region: hit, cover }); return subtract(piece, hit); });
      if (!rest.length) break;
    }
    return { out, rest };
  };
  const texts = placed.filter((row: Row) => row.box.text);
  // Each extent's first interval per axis, as spans over its region: an overlap of two extents lies in both, so two whose
  // spans leave a gap overlap nowhere and the exact clipping is skipped. (Not the border boxes: nowrap text runs past its box.)
  const spans = (piece: { region: Region; extent: { inline: Expression[][]; block: Expression[][]; basis: string } }) => ({ inline: span(piece.region, ...(piece.extent.inline[0] as [any, any])), block: span(piece.region, ...(piece.extent.block[0] as [any, any])) });
  const extentsOf = new Map(texts.map((row: Row) => [row, textExtents(row).map(piece => ({ ...piece, spans: spans(piece) }))]));
  // (Each text's block span is the union of its extents': the pairs it may have are with the texts it is near, spanIndex.)
  const textSpan = (row: Row) => extentsOf.get(row)!.reduce((u: number[] | null | undefined, piece) => u && piece.spans.block ? [Math.min(u[0], piece.spans.block[0]), Math.max(u[1], piece.spans.block[1])] : null, [Infinity, -Infinity]);
  const textSpans = texts.map(textSpan).map((s: number[] | null | undefined) => s && s[0] <= s[1] ? s : null);
  const nearTexts = spanIndex(textSpans);
  for (let i = 0; i < texts.length; i++) for (const j of nearTexts(textSpans[i])) {
    if (j <= i) continue;
    const a = texts[i], b = texts[j];
    const pairs = extentsOf.get(a)!.flatMap((pa) => extentsOf.get(b)!.filter((pb: any) => !spansApart(pa.spans.inline, pb.spans.inline) && !spansApart(pa.spans.block, pb.spans.block)).map((pb: any) => [pa, pb]));
    if (!pairs.length) continue;
    const aAbove = paintsAbove(a, layer(a), b, layer(b));
    for (const [pa, pb] of pairs) {
      let overlap = intersect(pa.region, pb.region);
      for (const axis of ['inline', 'block']) {
        const intervals = [...pa.extent[axis], ...pb.extent[axis]];
        for (let m = 0; m < intervals.length && overlap; m++) for (let n = m + 1; n < intervals.length && overlap; n++)
          overlap = below(below(overlap, intervals[m][0], intervals[n][1])!, intervals[n][0], intervals[m][1]);
      }
      if (!overlap) continue;
      const extra = { rule: 'text-collision', other: b.path, basis: [pa.extent.basis, pb.extent.basis] };
      if (a.position === 'absolute' || b.position === 'absolute') { exempted.push({ code: 'E_LAYOUT_TEXT_COLLISION', rule: 'text-collision', box: a.box.label, path: a.path, other: b.path, ...ranges(overlap), basis: extra.basis, reason: 'intentional overlay: one box is positioned above the flow' }); continue; }
      // A partial clip (clip-path, clip) on either text or its ancestors may cut the text away where they cross, and
      // one on the cover may let the lower text show: not modeled, so Unknown there.
      const clipOf = (row: Row) => (row.chain ?? [row.paint]).find((layer: Paint | null | undefined) => layer?.clip)?.clip;
      const clipped = clipOf(a) ?? clipOf(b);
      if (clipped) { report(findings, 'U_LAYOUT_TEXT_CLIPPED', 'unknown', `${a.box.label} and ${b.box.label} overlap where ${clipped} may cut one of them away; whether they cross where both show is not decided`, a, overlap, extra); continue; }
      const [upper, upperExtent, lower] = aAbove ? [a, pa.extent, b] : [b, pb.extent, a];
      const { out, rest } = occluded(overlap, upper, upperExtent, lower);
      for (const piece of out.filter(piece => clipOf(piece.cover))) report(findings, 'U_LAYOUT_TEXT_CLIPPED', 'unknown', `${a.box.label} and ${b.box.label} overlap, and ${piece.cover.box.label}, which would cover ${lower.box.label} there, is clipped by ${clipOf(piece.cover)}; whether they cross where both show is not decided`, a, piece.region, extra);
      for (const piece of out.filter(piece => !clipOf(piece.cover))) exempted.push({ code: 'E_LAYOUT_TEXT_COLLISION', rule: 'text-collision', box: a.box.label, path: a.path, other: b.path, ...ranges(piece.region), basis: extra.basis, cover: piece.cover.path, reason: `occlusion: ${upper.box.label} paints on the opaque background of ${piece.cover.box.label}, which covers ${lower.box.label}'s text there` });
      for (const region of rest) report(findings, 'E_LAYOUT_TEXT_COLLISION', 'error', `${a.box.label} and ${b.box.label} overlap`, a, region, extra);
    }
  }

  // target-undersized (WCAG 2.2 SC 2.5.8): interactive boxes need targetSize × targetSize.
  if (block) for (const row of geometry.filter((row: Row) => ['button', 'a'].includes(row.box.tag) && row.block)) {
    for (const [axis, size] of [['inline', row.inline!], ['block', row.block!]] as [string, Expression][]) {
      const failed = below(row.region, size, scalar(targetSize));
      if (failed) { report(findings, 'E_LAYOUT_TARGET_SIZE', 'error', `${row.box.label} is smaller than the ${targetSize}px target size on the ${axis} axis`, row, failed, { rule: 'target-undersized', axis }); break; }
    }
  }

  // clipped-content / nested-scroll: obligations a contract waived that do fail.
  const byPath = new Map(geometry.map((row: Row) => [row.path, row]));
  const owner = (path: string) => { for (let p = path; p; p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') { const row: any = byPath.get(p); if (row && row.overflow !== 'visible') return row; } return null; };
  const scrolling = [];
  for (const entry of waived) {
    const container: Row | null = owner(entry.self ? entry.path : entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : entry.path);
    if (!container) continue;
    if (container.overflow === 'clip') report(warnings, 'W_LAYOUT_CLIPPED', 'warning', `${entry.box.label} is cut off by ${container.box.label} (overflow ${container.overflowValue})`, entry, entry.region, { rule: 'clipped-content', container: container.path, axis: entry.axis });
    else if (container.overflow === 'scroll') scrolling.push({ container, region: entry.region });
  }
  for (const inner of scrolling) for (const outer of scrolling) {
    if (inner.container === outer.container || !inner.container.path.startsWith(outer.container.path + '/')) continue;
    const both = intersect(inner.region, outer.region);
    if (both) report(warnings, 'W_LAYOUT_NESTED_SCROLL', 'warning', `${inner.container.box.label} scrolls inside ${outer.container.box.label}`, inner.container, both, { rule: 'nested-scroll', outer: outer.container.path });
  }
  return { findings: dedupe(findings), warnings: dedupe(warnings), exempted: dedupe(exempted) };
}

// One row per (code, path, axis, region): the solver revisits boxes per case.
function dedupe(rows: any[]) {
  const seen = new Set<string>();
  return rows.filter(row => { const key = JSON.stringify([row.code, row.path, row.axis, row.other, row.range, row.heightRange]); if (seen.has(key)) return false; seen.add(key); return true; });
}
