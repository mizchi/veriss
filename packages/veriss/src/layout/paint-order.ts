// Paint order of geometry rows (CSS 2 Appendix E), shared by the judges that ask which of two boxes paints above the
// other: the accessibility rules (occlusion, obscured text) and the integrity rules (text collision).
import { parseColor, opaqueValue } from '../color/index.ts';
import type {Row} from './types.ts';
import type { Paint } from './types.ts';

// (Each path split once: tree order compares the same paths for every pair a judge asks about. Read only.)
const segmented = new Map<string, readonly string[]>();
const segments = (path: string) => { let parts = segmented.get(path); if (!parts) { if (segmented.size > 100_000) segmented.clear(); segmented.set(path, parts = Object.freeze(path.split('/'))); } return parts; };
export const isAncestor = (a: string, b: string): boolean => b.startsWith(a + '/');
export const related = (a: string, b: string): boolean => a === b || isAncestor(a, b) || isAncestor(b, a);
export const parentPath = (p: string): string => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
/** Pre-order tree comparison of two paths. */
export function treeOrder(a: string, b: string): number {
  const x = segments(a), y = segments(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return (Number(x[i]) || 0) - (Number(y[i]) || 0);
  return x.length - y.length;
}

// Also (measured in Chromium) position: fixed and sticky with z-index auto, a backdrop filter, and will-change naming
// a property that would make one: a descendant's z-index does not escape them.
export const willStack: RegExp = /(?:^|,\s*)(?:transform|translate|rotate|scale|opacity|filter|backdrop-filter|perspective|isolation|mix-blend-mode|clip-path|mask|contain)(?:\s*,|$)/;
export const createsContext = (r: Row): boolean => (r.zIndex !== null && r.zIndex !== undefined) || !opaqueValue(r.paint.opacity) || r.paint.isolation === 'isolate' || Boolean(r.paint.preserve3d) || (r.paint.transform ?? 'none') !== 'none'
  || r.position === 'fixed' || Boolean(r.sticky) || Boolean(r.paint.stacks) || (r.paint.backdropFilter ?? 'none') !== 'none' || (r.paint.filter ?? 'none') !== 'none' || willStack.test(r.paint.willChange ?? 'auto');

// Replaced content paints with the inline content (step 7), atomically, even for a block-level box (CSS 2 Appendix E
// 7.2): a later image or control may cover earlier text, so it keeps tree order (whether its pixels are opaque is not known).
const replacedTags = new Set(['img', 'svg', 'video', 'canvas', 'iframe', 'object', 'embed', 'picture', 'input', 'select', 'textarea']);

// A box that paints a fully opaque background (no image, no opacity below 1 on it or an ancestor): what lies below it
// in paint order does not show through its border box.
export const opaqueBackground = (row: Row): boolean => { const c = parseColor(row.paint.backgroundColor); return Boolean(c && c.a >= 1 && row.paint.backgroundImage === 'none' && opaqueValue(row.paint.opacity ?? '1') && (row.chain ?? []).every((layer: Paint) => opaqueValue(layer.opacity ?? '1'))); };

/**
 * Paint order over `everything` (all geometry rows, generated boxes included).
 * Stacking contexts: a box with an integer z-index, opacity below 1, or isolation: isolate paints with its descendants
 * as one layer of its parent context: negative z, then in-flow boxes, then z 0/auto layers (tree order), then positive
 * z. Two boxes compare inside their deepest common context, by the layers that hold them there; inside one layer the
 * tree-order rules apply.
 */
export function paintOrder(everything: Row[]): {
  rowAt: (path: string) => Row | undefined;
  /** The path of the positioned box whose layer a row paints in, or null. */
  layer: (row: Row) => string | null; contexts: (row: Row) => any[]; layerIn: (row: Row, within: string) => string | null;
  paintsAbove: (cover: Row, above: string | null, target: Row, own: string | null) => boolean; paintsOverText: (cover: Row, target: Row) => boolean;
} {
  // Rows by path (the first row of a path, as a scan would find it). The rows are complete when the judges ask: layout
  // has pushed every geometry row by then. A lookup for each ancestor of each compared pair made a scan O(N³) (#12).
  const byPath = new Map<string, Row>();
  for (const g of everything) if (!byPath.has(g.path)) byPath.set(g.path, g);
  const rowAt = (path: string) => byPath.get(path);
  // The nearest positioned ancestor-or-self (its path), or null.
  const layer = (row: Row) => { for (let p = row.path; p; p = parentPath(p)) { const r = rowAt(p); if (r && r.position !== 'static') return p; } return null; };
  // Each row's stacking contexts, kept: the judges ask for them once per compared pair, and the rows do not change.
  // (Read only by the callers below.)
  const contextsOf = new Map<Row, any>(), creates = new Map<any, boolean>();
  const createsOnce = (r: Row) => { let c = creates.get(r); if (c === undefined) creates.set(r, c = createsContext(r)); return c; };
  const contexts = (row: Row): Row[] => { let out = contextsOf.get(row); if (out) return out; out = []; for (let p = row.path; p; p = parentPath(p)) { const r = p === row.path ? row : rowAt(p); if (r && createsOnce(r)) out.unshift(r); } contextsOf.set(row, out); return out; };
  // The nearest positioned ancestor-or-self strictly inside `within` (a context path, or '' for the root).
  // (By row, then by context: a key joining the two paths in one string could make two pairs one.)
  const layersIn = new Map<Row, Map<any, any>>();
  const layerIn = (row: Row, within: string) => {
    let of = layersIn.get(row);
    if (!of) layersIn.set(row, of = new Map());
    if (of.has(within)) return of.get(within);
    let found = null;
    for (let p = row.path; p && p !== within; p = parentPath(p)) { const r = rowAt(p); if (r && r.position !== 'static') { found = p; break; } }
    of.set(within, found);
    return found;
  };
  const keyIn = (row: Row, representative: Row | undefined, within: string) => {
    if (representative) { const z = representative.zIndex ?? 0; return { tier: z < 0 ? 1 : z > 0 ? 4 : 3, z, path: representative.path, context: true }; }
    const l = layerIn(row, within);
    return l ? { tier: 3, z: 0, path: l } : { tier: 2, z: 0, path: row.path };
  };
  /** Whether `cover` (in layer `above`) paints above `target` (in layer `own`). */
  const paintsAbove = (cover: Row, above: string | null, target: Row, own: string | null) => {
    const ca = contexts(cover), cb = contexts(target);
    let k = 0; while (k < ca.length && k < cb.length && ca[k] === cb[k]) k++;
    const within = k ? ca[k - 1].path : '';
    const a = keyIn(cover, ca[k], within), b = keyIn(target, cb[k], within);
    if (a.context || b.context) return a.tier !== b.tier ? a.tier > b.tier : a.z !== b.z ? a.z > b.z : treeOrder(a.path, b.path) > 0;
    if (k) { // both in the same context: the tree-order rules, with layers taken inside it
      const la = layerIn(cover, within), lb = layerIn(target, within);
      if (!la) return !lb && treeOrder(cover.path, target.path) > 0;
      return !(lb && (isAncestor(la, lb) || la === lb || treeOrder(la, lb) < 0));
    }
    if (!above) return !own && treeOrder(cover.path, target.path) > 0;
    return !(own && (isAncestor(above, own) || above === own || treeOrder(above, own) < 0));
  };
  /**
   * Whether `cover` paints above the text of `target` (its in-flow inline content), not above its box. Inside one
   * stacking context, with neither in a positioned layer, the backgrounds of in-flow block-level boxes paint (step 4)
   * before all in-flow inline content (step 7): a later block's background lies under earlier text that reaches over
   * it. A box that paints with the inline content (a flex or grid item, an inline-level box, replaced content) paints
   * there atomically, in tree order: a later one, and what is inside it, covers earlier text. The box that holds both
   * paints its own items in that order too, so only the cover's boxes below the nearest one holding the target count.
   * Inside one positioned layer the same holds.
   * Hit testing differs (the later block's box takes the pointer away from the glyphs): occlusion keeps paintsAbove.
   */
  const paintsOverText = (cover: Row, target: Row) => {
    if (!paintsAbove(cover, layer(cover), target, layer(target))) return false;
    const ca = contexts(cover), cb = contexts(target);
    let k = 0; while (k < ca.length && k < cb.length && ca[k] === cb[k]) k++;
    if (ca[k] || cb[k]) return true;
    const within = k ? ca[k - 1].path : '';
    // Different positioned layers: ordered by paintsAbove. One layer (z-index auto) paints its in-flow content in the
    // same steps, as if it made a stacking context.
    if (layerIn(cover, within) !== layerIn(target, within)) return true;
    for (let p = cover.path; p && p !== within && !isAncestor(p, target.path); p = parentPath(p)) {
      const r = p === cover.path ? cover : rowAt(p);
      if (r && (r.paintsInline || replacedTags.has(r.box.tag))) return true;
    }
    return false;
  };
  return { rowAt, layer, contexts, layerIn, paintsAbove, paintsOverText };
}
