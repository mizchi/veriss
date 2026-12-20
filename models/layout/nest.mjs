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
  const items = c => c.items.map(it => { const k = i++; return `<div class="${box}${k}">${it.child ? items(it.child) : content(k)}</div>`; }).join('');
  return `<div class="${rootClass}">${items(root)}</div>`;
}

export const countBoxes = root => { let n = 0; walk(root, () => n++); return n; };

/**
 * The leaf items (no child), by document index, and whether content put in one can change a box: only an auto-height
 * item of a wrapping flex container, whose line is as tall as its content (CSS Flexbox §9.4 step 7).
 */
export function leaves(root) {
  const out = []; let i = 0;
  walk(root, (c, it) => { const k = i++; if (!it.child) out.push({ index: k, sizedByContent: c.wrap === 'wrap' && (it.height === undefined || it.height === 'auto') }); });
  return out;
}

// A nested configuration: the stage-2 configuration of the seed, and to some items a child from a derived seed, down to
// `depth` levels. A nested flex container has no height of its own; an item of a wrapping container gets a child only
// when its height is written (Main.lean rejects the rest).
export function randomNested(seed, { depth = 2, chance = 0.5 } = {}) {
  const r = rng(seed ^ 0x51ed);
  const make = (s, kind) => kind === 'grid' ? randomGrid2(s) : randomFlex2(s, { max: r() < 0.5, wrap: r() < 0.3 });
  const build = (s, level, nested) => {
    const c = make(s, r() < 0.5 ? 'grid' : 'flex');
    if (nested) delete c.height;
    c.items = c.items.map((it, k) => {
      const autoInWrap = c.wrap === 'wrap' && (it.height === undefined || it.height === 'auto');
      return level < depth && !autoInWrap && r() < chance ? { ...it, child: build(s * 31 + k + 1, level + 1, true) } : it;
    });
    return c;
  };
  return build(seed, 0, false);
}
