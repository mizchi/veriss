// An absolute box that hangs out of its containing block (a dropdown under a short menu item, a cursor line over a
// timeline, a badge on a card's corner) is an authored overlay: the overhang alone hides nothing. It harms the user
// through a consequence, judged here on the geometry the engine proved:
//
//   - the nearest ancestor that clips its overflow on that axis (the containing block itself, or an ancestor of it:
//     CSS Overflow 3 §3, the containing block chain passes through it) hides the part outside its padding box
//     (overflow hidden / clip)                                                       → E_LAYOUT_ABSOLUTE_CLIPPED
//   - that ancestor scrolls (auto / scroll): the part before its start edge can never be scrolled to
//                                                                                    → E_LAYOUT_ABSOLUTE_START
//     and the part past its end grows its scrollable overflow beyond its padding box and its in-flow content (an
//     extra scroll range, a scrollbar that would not be there)                       → E_LAYOUT_ABSOLUTE_END
//   - no such ancestor: the page. Before its left or top edge nobody can scroll to it → E_LAYOUT_ABSOLUTE_START;
//     past the viewport and the page's in-flow content it makes the page scroll (horizontally, or a page that fits
//     the viewport scroll vertically)                                                → E_LAYOUT_ABSOLUTE_END
//     (inside a position: fixed ancestor the viewport is the limit at every scroll position).
//
// Everything else (the overhang stays visible and adds no scrolling) is an intentional overlay: listed as exempted.
//
// The same judge takes the empty descent of an image's line past a box of definite height that shows its overflow
// (entry.strut: the gap in px; entry.extent: where the line ends below the box's top edge; checklist I41): nothing is
// painted there, so an ancestor that clips it loses nothing, but it grows the scroll range of the scroller around it
// or of the page as in-flow content would. Where that makes one that fits scroll, or grows one by more than the
// tolerance, it is the box's E_LAYOUT_TRACKS (its content's line does not fit it); anything less is left to the box's
// W_LAYOUT_IMAGE_BASELINE_GAP.
// Where a position is not proved (inside a scroll container, outside the scroll-zero layout) the overhang is returned
// as deferred, for the caller to judge at scroll offset 0.
import { exact, number, cmp, q, sub } from './linear.ts';
import { scalar, width, height, sum, diff, evaluate, sample, clip } from './region.ts';
import { intersect } from './integrity.ts';
import type {Row, Finding} from './types.ts';
import type {Region, Expression, Point} from './region.ts';
import type { Constraint } from './region.ts';
import type { Rational } from './linear.ts';

const below = (region: Region | null, value: Expression, limit: Expression) => region && clip(region, diff(limit, value), true); // value < limit
const isUnder = (ancestor: string, path: string) => path.startsWith(ancestor + '/');
const parentOf = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const at = (row: Row) => row.origin ?? row.clipOrigin ?? null;
const startEdge: Record<string, any> = { inline: 'left', block: 'top' }, endEdge: Record<string, any> = { inline: 'right', block: 'bottom' };
// Every constraint of `outer` holds at every vertex of `inner`: inner ⊆ outer (both convex).
const contains = (outer: Region, inner: Region) => outer.constraints.every((c: Constraint) => inner.vertices.every((v: Point) => cmp(evaluate(c.slack, v), q(0)) >= 0));

// How far an absolute box may grow a scroll range that exists anyway (its content already scrolls) before that is an
// error rather than a warning: a few px past the content (a cursor as tall as the rows under a playhead) is real but
// not an empty scroll; the size of a small target (WCAG 2.5.8) is where an empty stretch starts to be scrolled through.
export const SCROLL_GROWTH_TOLERANCE = 24;

export function judgeOverhangs({ geometry, overhangs }: { geometry: Row[]; overhangs: Row[] }, { block, ranges }: any): any {
  const findings: Finding[] = [], warnings: Finding[] = [], exempted: any[] = [], deferred: Row[] = [];
  const byPath = new Map();
  for (const row of geometry) { if (!byPath.has(row.path)) byPath.set(row.path, []); byPath.get(row.path).push(row); }
  const absolutes = geometry.filter((row: Row) => row.position === 'absolute' || row.position === 'fixed' || row.fixed).map((row: Row) => row.path);
  const overlaid = (path: string) => absolutes.some((a: string) => a === path || isUnder(a, path));
  const clipsOn = (row: Row, axis: string) => Boolean(row.overflowClips?.[axis]);
  // Between `top` (exclusive) and `path` (exclusive), a box that clips on the axis: its content's extent is clipped.
  const clippedBetween = (top: string, path: string, axis: string) => { for (let p = parentOf(path); p && p !== top; p = parentOf(p)) if ((byPath.get(p) ?? []).some((r: Row) => clipsOn(r, axis))) return true; return false; };
  const strutText = (entry: Row) => `${entry.box.label}'s line keeps the font's descent (${exact(entry.strut!)}px of empty space) under its image, past the box's bottom edge and`;
  const witness = (region: Region) => { const p = sample(region); return { viewport: number(p.x), viewportExact: exact(p.x), ...(block ? { viewportHeight: number(p.y), viewportHeightExact: exact(p.y) } : {}) }; };
  const where = (p: Point) => `viewport ${exact(p.x)}px${block ? ` × ${exact(p.y)}px` : ''}`;
  const seen = new Set<string>();
  const report = (code: string, entry: Row, region: Region, container: Row | null, message: any, amount?: Expression) => {
    const key = JSON.stringify([code, entry.path, entry.axis, ranges(region)]);
    if (seen.has(key)) return; seen.add(key);
    const p = sample(region);
    findings.push({ code, severity: 'error', box: entry.box.label, path: entry.path, source: entry.box.source, axis: entry.axis,
      container: container ? container.box.label : 'viewport', ...(container ? { containerPath: container.path } : {}), containingBlock: entry.containingLabel,
      message: message(p, amount ? exact(evaluate(amount, p)) : null), ...ranges(region),
      signature: JSON.stringify([entry.path, code, entry.axis, entry.side, container?.path ?? 'viewport']), witness: { ...witness(region), ...(amount ? { overflow: number(evaluate(amount, p)) } : {}) } });
  };
  const exempt = (entry: Row, region: Region) => entry.strut !== undefined ? null : exempted.push({ code: entry.side === 'start' ? 'E_LAYOUT_ABSOLUTE_START' : 'E_LAYOUT_ABSOLUTE_END', rule: 'absolute-overhang', box: entry.box.label, path: entry.path, axis: entry.axis, side: entry.side, ...ranges(region),
    reason: 'intentional overlay: the absolute box hangs out of its containing block, unclipped, and adds no scrolling' });
  // The end of the in-flow content under `top` (within `pieces`): the scrollable overflow the box would grow past.
  // A content box shown in only part of a piece is applied there (the rest of the piece is not judged: lenient).
  let skip: any = null; // (the box whose line is judged: its descendants end with the line, not before it)
  const content = (top: string | null, axis: string) => geometry.filter((row: Row) => at(row) && row[axis] && !overlaid(row.path) && (top === null || isUnder(top, row.path)) && !clippedBetween(top ?? '', row.path, axis) && !(skip && isUnder(skip, row.path)));
  const holdsAt = (region: Region, p: Point) => region.constraints.every(c => cmp(evaluate(c.slack, p), q(0)) >= 0);
  // The end of the scrollable overflow without the box at a point: the limit (padding box or viewport) or the content.
  const extentAt = (p: Point, top: string | null, axis: string, padEnd: Expression | undefined, limit: Expression) => content(top, axis).filter((row: Row) => holdsAt(row.region, p))
    .map((row: Row) => evaluate(sum(sum((at(row)! as any)[axis], row[axis]), (padEnd ?? scalar(0))), p)).reduce((m: Rational, v: Rational) => cmp(v, m) > 0 ? v : m, evaluate(limit, p));
  const pastContent = (pieces: any[], top: string | null, end: Expression, axis: any, padEnd: Expression | undefined) => {
    for (const row of content(top, axis)) {
      const rowEnd = sum(sum((at(row)! as any)[axis], row[axis]), (padEnd ?? scalar(0)));
      pieces = pieces.flatMap(piece => {
        const shared = intersect(piece, row.region);
        if (!shared) return [piece];
        const kept = below(contains(row.region, piece) ? piece : shared, rowEnd, end);
        return kept ? [kept] : [];
      });
      if (!pieces.length) break;
    }
    return pieces;
  };

  for (const entry of overhangs) {
    skip = entry.strut !== undefined ? entry.path : null;
    for (const row of (byPath.get(entry.path) ?? [])) {
      const own = intersect(entry.region, row.region);
      if (!own) continue;
      // The ancestors that can clip it: its containing block and the containing block's ancestors, nearest first, up
      // to its nearest fixed ancestor (whose overflow ancestors do not clip it).
      const chain = [];
      for (let p = entry.containingPath; p; p = parentOf(p)) { chain.push(p); if (row.fixedFrom && p === row.fixedFrom) break; }
      const fixed = Boolean(row.fixedFrom) && row.fixedFrom !== entry.path;
      let pending = [own];
      for (const path of chain) {
        const next = [];
        for (const piece of pending) {
          let rest = [piece];
          for (const owner of (byPath.get(path) ?? []).filter((r: Row) => clipsOn(r, entry.axis) && !r.box.documentRoot)) {
            const shared = intersect(piece, owner.region);
            if (!shared) continue;
            judgeAgainst(entry, row, owner, shared);
            rest = contains(owner.region, piece) ? [] : rest; // partly covered: the rest is judged further up too (conservative)
          }
          next.push(...rest);
        }
        pending = next;
        if (!pending.length) break;
      }
      for (const piece of pending) judgePage(entry, row, piece, fixed);
    }
  }

  function judgeAgainst(entry: Row, row: Row, owner: Row, region: Region) {
    const axis = entry.axis;
    if (!at(row) || !at(owner)) { deferred.push({ ...entry, region }); return; }
    const value = String(axis === 'inline' ? owner.overflowX : owner.overflowY);
    const cut = ['hidden', 'clip'].includes(value);
    const s = (at(row)! as any)[axis], e = sum(s, entry.extent ?? row[axis]);
    const padStart = sum((at(owner)! as any)[axis], scalar((owner.borders! as any)[startEdge[axis]])), padEnd = diff(sum((at(owner)! as any)[axis], owner[axis]), scalar((owner.borders! as any)[endEdge[axis]]));
    const name = owner.box.label, cb = entry.containingLabel;
    if (entry.side === 'start') {
      const failed = below(region, s, padStart);
      if (failed) report(cut ? 'E_LAYOUT_ABSOLUTE_CLIPPED' : 'E_LAYOUT_ABSOLUTE_START', entry, failed, owner, (p: Point, n: number) => cut
        ? `${entry.box.label} hangs out of its containing block ${cb} and reaches ${n}px before the ${startEdge[axis]} edge of ${name}, which hides its overflow (overflow-${axis === 'inline' ? 'x' : 'y'}: ${value}): that part is cut off on the ${axis} axis at ${where(p)}`
        : `${entry.box.label} hangs out of its containing block ${cb} and reaches ${n}px before the ${startEdge[axis]} edge of the scroll container ${name}, which never scrolls there: that part cannot be reached on the ${axis} axis at ${where(p)}`, diff(padStart, s));
      if (!failed) exempt(entry, region);
      return;
    }
    if (cut && entry.strut !== undefined) return; // (empty line space cut off: nothing lost)
    if (cut) {
      const failed = below(region, padEnd, e);
      if (failed) report('E_LAYOUT_ABSOLUTE_CLIPPED', entry, failed, owner, (p: Point, n: number) => `${entry.box.label} hangs out of its containing block ${cb} and reaches ${n}px past the ${endEdge[axis]} edge of ${name}, which hides its overflow (overflow-${axis === 'inline' ? 'x' : 'y'}: ${value}): that part is cut off on the ${axis} axis at ${where(p)}`, diff(e, padEnd));
      else exempt(entry, region);
      return;
    }
    const padding = axis === 'inline' ? owner.paddingInlineEnd : owner.paddingBlockEnd;
    const grows = pastContent([below(region, padEnd, e)].filter(Boolean), owner.path, e, axis, padding);
    graded(entry, grows, owner, owner.path, e, axis, padding, padEnd, entry.strut !== undefined ? (p: Point, n: string, fits: boolean) => `${strutText(entry)} past the ${endEdge[axis]} edge of the scroll container ${name} and past its content: it ${fits ? `makes ${name} scroll (its content fits) by ${n}px` : `grows ${name}'s scroll range by ${n}px`} at ${where(p)}` : (p: Point, n: string, fits: boolean) => `${entry.box.label} hangs out of its containing block ${cb} past the ${endEdge[axis]} edge of the scroll container ${name} and past its content: it ${fits ? `makes ${name} scroll (its content fits) by ${n}px` : `grows ${name}'s scroll range by ${n}px`} on the ${axis} axis at ${where(p)}`);
    if (!grows.length) exempt(entry, region);
  }

  // Growing a scroll range: an error where the content fits without the box (a scroll range from nothing) or where it
  // grows by more than the tolerance; otherwise a warning with the amount.
  function graded(entry: Row, grows: Region[], owner: Row | null, top: string | null, e: Expression, axis: string, padEnd: Expression | undefined, limit: Expression, message: any) {
    for (const piece of grows) {
      const fits = pastContent([piece], top, sum(limit, scalar('0.015625')), axis, padEnd);
      const far = pastContent([piece], top, diff(e, scalar(SCROLL_GROWTH_TOLERANCE)), axis, padEnd).map(r => below(r, sum(limit, scalar(SCROLL_GROWTH_TOLERANCE)), e)).filter(Boolean);
      const amount = (p: Point, fit: boolean | any[]) => exact(sub(evaluate(e, p), fit ? evaluate(limit, p) : extentAt(p, top, axis, padEnd, limit)));
      for (const [pieces, fit] of [[fits, true], [far, false]]) for (const r of (pieces as any)) report(entry.strut !== undefined ? 'E_LAYOUT_TRACKS' : 'E_LAYOUT_ABSOLUTE_END', entry, r, owner, (p: Point) => message(p, amount(p, fit), fit));
      if (fits.length || far.length || entry.strut !== undefined) continue;
      const p = sample(piece), key = JSON.stringify(['W', entry.path, entry.axis, ranges(piece)]);
      if (seen.has(key)) continue; seen.add(key);
      warnings.push({ code: 'W_LAYOUT_ABSOLUTE_SCROLL_GROWTH', severity: 'warning', box: entry.box.label, path: entry.path, source: entry.box.source, axis: entry.axis,
        container: owner ? owner.box.label : 'viewport', ...(owner ? { containerPath: owner.path } : {}), containingBlock: entry.containingLabel, ...ranges(piece), witness: { ...witness(piece), growth: number(sub(evaluate(e, p), extentAt(p, top, axis, padEnd, limit))) },
        message: `${message(p, amount(p, false), false)}: within ${SCROLL_GROWTH_TOLERANCE}px of a scroll range that exists anyway, so not an error (end the box with the content, e.g. height: 0 on a wrapper that only positions it)` });
    }
  }

  function judgePage(entry: Row, row: Row, region: Region, fixed: boolean) {
    const axis = entry.axis;
    if (!at(row)) { deferred.push({ ...entry, region }); return; }
    if (axis === 'block' && !block) { exempt(entry, region); return; }
    const s = (at(row)! as any)[axis], e = sum(s, entry.extent ?? row[axis]), limit = axis === 'inline' ? width : height, cb = entry.containingLabel;
    if (entry.side === 'start') {
      const failed = below(region, s, scalar(0));
      if (failed) report('E_LAYOUT_ABSOLUTE_START', entry, failed, null, (p: Point, n: number) => `${entry.box.label} hangs out of its containing block ${cb} and reaches ${n}px before the ${startEdge[axis]} edge of the ${fixed ? 'viewport' : 'page (viewport)'}, where nobody can scroll to it, on the ${axis} axis at ${where(p)}`, diff(scalar(0), s));
      else exempt(entry, region);
      return;
    }
    const past = below(region, limit, e);
    if (fixed) {
      if (past) report('E_LAYOUT_ABSOLUTE_END', entry, past, null, (p: Point, n: number) => `${entry.box.label} hangs out of its containing block ${cb} and reaches ${n}px past the ${endEdge[axis]} edge of the viewport inside a position: fixed box, where nobody can scroll to it, on the ${axis} axis at ${where(p)}`, diff(e, limit));
      else exempt(entry, region);
      return;
    }
    const grows = past ? pastContent([past], null, e, axis, undefined) : [];
    graded(entry, grows, null, null, e, axis, undefined, limit, entry.strut !== undefined ? (p: Point, n: string, fits: boolean) => `${strutText(entry)} past the bottom edge of the viewport and the page's content: ${fits ? `the page scrolls vertically for it by ${n}px` : `it grows the page's vertical scroll range by ${n}px`} at ${where(p)}` : (p: Point, n: string, fits: boolean) => `${entry.box.label} hangs out of its containing block ${cb} past the ${endEdge[axis]} edge of the viewport and the page's content: ${fits ? `the page scrolls ${axis === 'inline' ? 'horizontally' : 'vertically'} for it by ${n}px` : `it grows the page's ${axis === 'inline' ? 'horizontal' : 'vertical'} scroll range by ${n}px`} at ${where(p)}`);
    if (!grows.length) exempt(entry, region);
  }
  return { findings, warnings, exempted, deferred };
}
