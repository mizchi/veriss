// Nested L1 (models/lean/L1/Nest.lean): an item may hold `child`, another L1 container laid out in the item's content box.
// The item element is that container. The root carries the class `root` (c) and the items the classes `box` + 0, 1, …
// (b0, b1, …) in document order (an item, then its children), the order the Lean oracle lists their boxes in.
import { containerDecls, itemDecls } from './spec.mjs';
import { rng, randomGrid2, randomFlex2 } from './random.mjs';

function walk(c, visit, nested = false) {
  for (const it of c.items) {
    visit(c, it, nested);
    if (it.child) walk(it.child, visit, true);
  }
}

export function nestedCSS(root, { root: rootClass = 'c', box = 'b' } = {}) {
  const css = [`.${rootClass}{${containerDecls(root)}}`];
  let i = 0;
  walk(root, (c, it) => css.push(`.${box}${i++}{${itemDecls(c, it)}${it.child ? `;${containerDecls(it.child, { nested: true })}` : ''}}`));
  return css.join('');
}

/** `content(i)` is HTML put in leaf item i (an item with no child); L1 sizes never depend on it. */
export function nestedHTML(root, { root: rootClass = 'c', box = 'b', content = () => '' } = {}) {
  let i = 0;
  // An item's declared `content` (a height) is a block of that height, then whatever `content(i)` adds.
  const items = c => c.items.map(it => { const k = i++; return `<div class="${box}${k}">${it.child ? items(it.child) : `${it.content ? `<div class="x" style="height:${it.content.height}px"></div>` : ''}${content(k)}`}</div>`; }).join('');
  return `<div class="${rootClass}">${items(root)}</div>`;
}

const autoHeight = it => it.height === undefined || it.height === 'auto';

/**
 * Where each box is, in document order: its depth (0: an item of the root container) and how many items come before it
 * in its container and in those around it (the places where a browser's rounding of the space between items adds up).
 */
export function places(root) {
  const out = [];
  (function add(c, depth, around) {
    c.items.forEach((it, k) => { out.push({ depth, before: around + k }); if (it.child) add(it.child, depth + 1, around + k); });
  })(root, 0, 0);
  return out;
}

/**
 * How far each box may be from the exact one in a browser: [position, size] in px. WebKit floors each distributed space to
 * 1/64px, and the floors add up along a line and down the nesting; the others place every box on its own.
 */
export const tolerances = (root, browser) => places(root).map(({ before }) => [browser === 'webkit' ? 0.05 + before / 64 : 0.05, 0.05]);

export const countBoxes = root => { let n = 0; walk(root, () => n++); return n; };

/**
 * The leaf items (no child), by document index, and whether content put in one can change a box: an auto-height item of
 * a wrapping flex container, whose line is as tall as its content (CSS Flexbox §9.4 step 7), or in an auto grid row,
 * which is as tall as its items (CSS Grid §12.4). Its declared `content` height is what those see.
 */
export function leaves(root) {
  const out = []; let i = 0;
  walk(root, (c, it) => { const k = i++; if (!it.child) out.push({ index: k, sizedByContent: autoHeight(it) && (c.wrap === 'wrap' || (c.display === 'grid' && c.rows[it.row[0] - 1]?.auto)) }); });
  return out;
}

/**
 * The content height of a configuration as models/lean/L1/Nest.lean defines it (Node.height), or null where it has none
 * (a wrapping flex row, an auto row an item spans with another row). Used to generate configurations the oracle accepts.
 */
export function contentHeight(c) {
  const kid = it => it.child ? contentHeight(it.child) : (it.content?.height ?? 0);
  const hs = c.items.map(kid);
  if (hs.some(h => h === null)) return null;
  const outer = (it, h) => (autoHeight(it) ? h + pb(it) : borderOf(it, it.height)) + (it.margin ? it.margin[0] + it.margin[2] : 0);
  if (c.display !== 'grid') return c.wrap === 'wrap' ? null : Math.max(0, ...c.items.map((it, k) => outer(it, hs[k])));
  const rows = resolveRows(c, hs);
  if (!rows) return null;
  return rows.reduce((a, r) => a + r, 0) + Math.max(0, rows.length - 1) * (c.rowGap ?? 0);
}
const pb = it => (it.padding ? it.padding[0] + it.padding[2] : 0) + (it.border ? it.border[0] + it.border[2] : 0);
const borderOf = (it, v) => (it.boxSizing === 'border-box' ? Math.max(0, v - pb(it)) : v) + pb(it);
function resolveRows(c, hs) {
  const auto = i => Boolean(c.rows[i]?.auto);
  const spans = it => Array.from({ length: it.row[1] - it.row[0] }, (_, d) => auto(it.row[0] - 1 + d)).some(Boolean);
  if (c.items.some(it => it.row[1] - it.row[0] > 1 && spans(it))) return null;
  return c.rows.map((r, i) => !auto(i) ? r.px : Math.max(0, ...c.items.flatMap((it, k) => it.row[0] === i + 1 ? [(autoHeight(it) ? hs[k] + pb(it) : borderOf(it, it.height)) + (it.margin ? it.margin[0] + it.margin[2] : 0)] : [])));
}

// A nested configuration: the stage-2 configuration of the seed, and to some items a child from a derived seed, down to
// `depth` levels. A nested flex container has no height of its own; an item of a wrapping container gets a child only
// when its height is written (Main.lean rejects the rest). With `auto`, grids make some rows auto (where the oracle can
// size them) and leaves get declared content heights.
export function randomNested(seed, { depth = 2, chance = 0.5, auto = false } = {}) {
  const r = rng(seed ^ 0x51ed);
  const make = (s, kind) => kind === 'grid' ? randomGrid2(s) : randomFlex2(s, { max: r() < 0.5, wrap: r() < 0.3 });
  const build = (s, level, nested) => {
    const c = make(s, r() < 0.5 ? 'grid' : 'flex');
    if (nested) delete c.height;
    c.items = c.items.map((it, k) => {
      const autoInWrap = c.wrap === 'wrap' && (it.height === undefined || it.height === 'auto');
      if (level < depth && !autoInWrap && r() < chance) return { ...it, child: build(s * 31 + k + 1, level + 1, true) };
      return auto && !autoInWrap && r() < 0.6 ? { ...it, content: { height: Math.floor(r() * 9) * 10 } } : it;
    });
    if (auto && c.display === 'grid') {
      c.rows = c.rows.map(row => (r() < 0.5 ? { ...row, auto: true } : row));
      // Back to px where the oracle could not size an auto row (an item spanning it with another row, a child without a
      // content height).
      if (!resolveRows(c, c.items.map(it => it.child ? contentHeight(it.child) : (it.content?.height ?? 0)))
        || c.items.some(it => it.child && contentHeight(it.child) === null)) c.rows = c.rows.map(({ auto: _, ...row }) => row);
    }
    return c;
  };
  return build(seed, 0, false);
}
