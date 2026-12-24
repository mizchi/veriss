import { compoundMatches as exactMatches, neighbors, PARENT } from './selectors.ts';
import { isPlaceholder } from './placeholders.ts';
import type {Box} from './types.ts';
import type { Selector, SelectorPart } from './types.ts';
import type { Rule } from './types.ts';
// A match that is not known (a dynamic attribute value) counts as a match: such a selector is never reported.
const compoundMatches = (selector: Selector, box: Box) => { try { return exactMatches(selector, box); } catch { return true; } };

// Selector usage (opt-in, options.selectors): every stylesheet selector against the elements of the analysed tree.
// A selector is judged on the element it styles: user-action states and pseudo-elements are ignored, since the
// question is whether the template has such an element at all. Reports:
//   W_CSS_SELECTOR_UNMATCHED  no element matches the rightmost compound (a near class name is suggested)
//   W_CSS_SELECTOR_RELATION   elements match each compound, but the combinators never hold together
// One tree is one state of the template; an adapter with several states (branches) intersects the warnings.
const distance = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    // A transposition (itme → item) is one edit (Damerau).
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
};
const relationWords: Record<string, any> = { '>': ['has a parent matching', 'parents'], ' ': ['is inside an element matching', 'ancestors'], '+': ['directly follows an element matching', 'previous siblings'], '~': ['follows an element matching', 'earlier siblings'] };

// The elements inside an inline svg: not boxes, but elements a selector can style (its shapes). The svg's box stands in
// as a host copy whose children are its top-level shapes, so the shapes have a parent with siblings to match against
// (+, ~, :first-child, :has(> …)); the laid-out box itself is left as it is.
function svgElements(boxes: Box[]) {
  const out: Box[] = [], hosts = new Map<Box, any>();
  const add = (nodes: Box[], parent: Box, path: string) => nodes.map((n: Box, i: number) => {
    const el: Box = { tag: n.tag, classes: [...n.classes], ...(n.id !== undefined ? { id: n.id } : {}), attributes: { ...(n.attributes ?? {}) }, path: `${path}/svg${i}`, label: n.id ? `#${n.id}` : n.classes.length ? n.classes.map((c: string) => `.${c}`).join('') : `${n.tag}@${path}/svg${i}`, children: [] };
    el[PARENT] = parent;
    out.push(el);
    el.children = add(n.children ?? [], el, el.path);
    return el;
  });
  for (const box of boxes) if (box.svgTree?.length) {
    const host = { ...box }; // keeps the PARENT symbol
    host.children = [...(box.children ?? []), ...add(box.svgTree, host, box.path)];
    hosts.set(box, host);
  }
  return { shapes: out, hosts };
}

// scope (options.scope): with ancestors 'scoped' (Svelte: every compound carries the component's hash) a selector never
// styles content behind a boundary, unless it is one of scope.reaching (the selectors, as analysed, whose :global part
// reaches out): Svelte's compiler reports the others as css_unused_selector.
const spaced = (selector: string) => String(selector).replace(/\s+/g, ' ').trim();
export function selectorUsage(rules: Rule[], boxes: Box[], scope: any): any {
  const sealed = scope?.ancestors === 'scoped', reaching = new Set((scope?.reaching ?? []).map(spaced));
  const { shapes, hosts } = svgElements(boxes);
  const elements = [...boxes.filter(box => !box.anonymous && !box.pseudo && !isPlaceholder(box)).map(box => hosts.get(box) ?? box), ...shapes];
  // Content an adapter could not see (a children slot, a child component) may hold the element a selector styles: the
  // selector is possible when its other compounds hold with that boundary's element as the subject's parent (>) or
  // as it or an ancestor of it (descendant), or with one of the boundary element's children as its sibling (+, ~).
  const holders = elements.filter(box => box.boundaries?.length);
  const holdsFrom = (selector: Selector, box: Box, i: number) => i >= (selector.chain ?? []).length || neighbors(box, selector.chain![i].combinator).some((n: Box) => compoundMatches(selector.chain![i].compound, n) && holdsFrom(selector, n, i + 1));
  // The subject and any of the compounds next to it (chain[0..k-1]) may be unseen; the first seen compound chain[k]
  // is the holder (>), it or an ancestor (descendant) or a child of it (+, ~), and the rest holds from there. The leftmost compound is
  // always a seen element.
  // A child component's root carries the classes the caller wrote on its tag (rootClasses, Vue): a selector whose
  // subject names one of them may style that root, a child of the holder, when the rest of the chain holds from there.
  const rootOf = (holder: any, b: any) => ({ tag: '*', classes: b.rootClasses, [PARENT]: holder });
  const onChildRoot = (selector: Selector) => holders.some(holder => (holder.boundaries ?? []).some((b: any) => b.rootClasses?.length
    && selector.parts.some((part) => part.kind === 'class' && b.rootClasses.includes(part.value)) && holdsFrom(selector, rootOf(holder, b) as any, 0)));
  const behindBoundary = (selector: Selector) => onChildRoot(selector) || !(sealed && !reaching.has(spaced(selector.source))) && holders.some(holder => {
    const chain = selector.chain ?? [];
    // a single compound is the leftmost one: it must be a seen element
    if (!chain.length) return false;
    return chain.some(({ compound, combinator }: { compound: Selector; combinator: string }, k: number) => {
      // unseen content sits directly in the holder: a seen sibling of it is one of the holder's children
      if (combinator === '+' || combinator === '~') return (holder.children ?? []).filter((c: any) => !c.anonymous && !c.pseudo).some((c: Box) => compoundMatches(compound, c) && holdsFrom(selector, c, k + 1));
      const anchors = combinator === '>' ? [holder] : [holder, ...neighbors(holder, ' ')];
      return anchors.some(a => compoundMatches(compound, a) && holdsFrom(selector, a, k + 1));
    });
  });
  const classes = new Set(elements.flatMap(box => box.classes));
  // The elements that may match a selector whose first part is a class, an id or a tag: those that have it, in element
  // order. The parts are tested in order and the first that fails ends the test before any later part could throw, so
  // no other element matches. (An element without a class list throws on a class part: it counts as a match, so it
  // is kept for every class.)
  const index = new Map<string, Box[]>(), unlisted = elements.filter(box => !Array.isArray(box.classes));
  const add = (key: string, box: Box) => { const list = index.get(key); if (list) list.push(box); else index.set(key, [box]); };
  for (const box of elements) {
    if (Array.isArray(box.classes)) for (const c of new Set(box.classes)) add(`class ${c}`, box);
    if (box.id !== undefined) add(`id ${box.id}`, box);
    add(`tag ${box.tag}`, box);
  }
  const candidates = (selector: Selector) => {
    const first = selector.parts?.[0];
    if (first?.kind === 'class') { const set = new Set([...(index.get(`class ${first.value}`) ?? []), ...unlisted]); return elements.filter(box => set.has(box)); }
    if (first?.kind === 'id') return index.get(`id ${first.value}`) ?? [];
    if (first?.kind === 'tag' && first.value !== '*') return index.get(`tag ${first.value}`) ?? [];
    return elements;
  };
  // Class names near a missing one (an edit distance is at least the difference in length), once per name.
  const nearNames = new Map<string, string[]>();
  const nearOf = (name: string) => {
    let near = nearNames.get(name);
    if (!near) {
      const limit = name.length <= 5 ? 1 : 2;
      nearNames.set(name, near = [...classes].filter(c => c !== name && Math.abs(c.length - name.length) <= limit && distance(c, name) <= limit).map(c => `.${c}`));
    }
    return near;
  };
  const rows = [], warnings = [];
  const seen = new Set<string>();
  for (const rule of rules.filter((rule: Rule) => !rule.attached)) for (const selector of rule.selectors) {
    const key = `${selector.source}\u0000${rule.file}\u0000${rule.line}`;
    if (seen.has(key)) continue; seen.add(key);
    const subjects = candidates(selector).filter((box: Box) => compoundMatches(selector, box));
    // Walk the chain outward, keeping the elements still in play at each step.
    let frontier = subjects, broken = null;
    for (let i = 0; i < (selector.chain ?? []).length && frontier.length; i++) {
      const { compound, combinator } = selector.chain![i];
      const next = [...new Set(frontier.flatMap((box: Box) => neighbors(box, combinator).filter((n: Box) => compoundMatches(compound, n))))];
      if (!next.length) { broken = { i, compound, combinator, from: frontier }; frontier = []; break; }
      frontier = next;
    }
    const holds = (box: Box, i: number) => i >= (selector.chain ?? []).length || neighbors(box, selector.chain![i].combinator).some((n: Box) => compoundMatches(selector.chain![i].compound, n) && holds(n, i + 1));
    const matched = broken ? 0 : subjects.filter((box: Box) => holds(box, 0)).length;
    const row: Record<string, any> = { selector: selector.source, file: rule.file, line: rule.line, matched };
    rows.push(row);
    if ((!subjects.length || broken) && behindBoundary(selector)) { row.unknown = 'boundary'; continue; }
    if (!subjects.length) {
      const missing = selector.parts.filter((part: SelectorPart) => part.kind === 'class' && !classes.has(part.value)).map((part: SelectorPart) => part.value);
      const near = missing.flatMap(nearOf);
      warnings.push({ code: 'W_CSS_SELECTOR_UNMATCHED', severity: 'warning', selector: selector.source, file: rule.file, line: rule.line,
        message: `${selector.source} matches no element of the template${missing.length ? ` (no element has class ${missing.map((m: string) => `.${m}`).join(', ')})` : ''}${near.length ? `; did you mean ${[...new Set(near)].join(' or ')}?` : ''}` });
    } else if (broken) {
      const [verb, noun] = relationWords[broken.combinator];
      const actual = [...new Set(broken.from.flatMap((box: Box) => neighbors(box, broken.combinator)).map((box: Box) => box.label))].slice(0, 6);
      const right = broken.i === 0 ? selector.parts.map((p: SelectorPart) => p.kind === 'class' ? `.${p.value}` : p.kind === 'id' ? `#${p.value}` : p.kind === 'tag' ? p.value : '').join('') || selector.source : broken.compound.source;
      warnings.push({ code: 'W_CSS_SELECTOR_RELATION', severity: 'warning', selector: selector.source, file: rule.file, line: rule.line, link: { combinator: broken.combinator, compound: broken.compound.source },
        message: `${selector.source}: ${broken.from.length} element(s) match ${broken.i === 0 ? right : `the part right of ${broken.compound.source}`}, but none ${verb} ${broken.compound.source}; ${actual.length ? `their ${noun} are ${actual.join(', ')}` : `they have no ${noun}`}. The selector and the template's structure disagree` });
    }
  }
  return { rows, warnings };
}
