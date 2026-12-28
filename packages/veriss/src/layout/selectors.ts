import postcss from 'postcss';
import type {Box} from './types.ts';
import type { Selector } from './types.ts';
import type { SelectorPart } from './types.ts';

// Contracts remain simple; stylesheet selectors additionally support reset idioms.
export {simpleSelector} from './simple-selector.ts';
export const greaterRank = (a: number[], b: number[]): boolean => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
const combine = (a: number[], b: number[]) => a.map((value, i) => value + b[i]);
/** The parent element of a box (set by the tree builder; a symbol, so spread copies keep it and JSON skips it). */
export const PARENT: any = Symbol('parent');
// Shadow trees (#48): a selector compiled from a tree scope's stylesheet (0, the document's, or a shadow root's) matches
// only elements of that scope; :host matches the shadow root's host from inside it. Compiled with no scope (contracts,
// the analysis's own selectors), a selector matches in every scope.
let compileScope: any;
/** Runs fn with the selectors it compiles scoped to a tree scope (or unscoped: undefined). */
export function inTreeScope(scope: number | undefined, fn: any): any { const before = compileScope; compileScope = scope; try { return fn(); } finally { compileScope = before; } }
const scopeOf = (box: Box) => box.treeScope ?? 0;
/** The tree scope selectors are being compiled for (undefined: unscoped). */
export const currentTreeScope = (): any => compileScope;
/** Whether a selector's subject is :host: a rule from inside the shadow tree on its host (the inner context). */
export const hostSubject = (selector: Selector): boolean => selector.parts?.some((p) => p.kind === 'host') === true;
// The parent in the DOM's own tree: the flat tree puts a slotted element under its slot (the host is its parent), and
// a shadow root's children under the host (which only :host matches from inside).
const domParent = (box: Box) => { const scope = scopeOf(box); let p = box[PARENT]; while (p && scopeOf(p) !== scope && p.shadowScope !== scope) p = p[PARENT]; return p; };
// A host's element children in the DOM: the ones slotted somewhere under it, by their index. One that no slot takes is
// not in the tree, so where it would count (a sibling, :has()), the answer is not known.
function slottedChildren(host: Box) {
  const out = [];
  (function walk(box) { for (const c of [...(box.children ?? []), ...(box.inline ?? [])]) { if (c.slotIndex !== undefined && domParent(c) === host) out.push(c); else walk(c); } })(host);
  if (out.length !== (host.lightElements ?? 0)) throw Object.assign(new Error(`${host.label ?? host.tag} has children that no slot of its shadow root takes: selectors that count them are not modeled`), { code: 'U_LAYOUT_SELECTOR' });
  return out.sort((a, b) => a.slotIndex! - b.slotIndex!);
}
// Split a complex selector at its top-level combinators: [{ combinator, text }], combinator joining it to the left.
function splitComplex(source: string) {
  const out: ({ combinator: string | null; text: string })[] = []; let depth = 0, current = '', pending: null | string = null, i = 0;
  const push = () => { if (current.trim()) { out.push({ combinator: out.length ? (pending ?? ' ') : null, text: current.trim() }); current = ''; pending = null; } };
  for (; i < source.length; i++) {
    const c = source[i];
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (depth === 0 && (c === '>' || c === '+' || c === '~')) { if (!current.trim() && !out.length) throw new Error(`Unsupported selector: ${source}`); push(); if (pending) throw new Error(`Unsupported selector: ${source}`); pending = c; continue; }
    if (depth === 0 && /\s/.test(c)) { push(); continue; }
    current += c;
  }
  push();
  if (pending) throw new Error(`Unsupported selector: ${source}`);
  return out;
}
// complex: a selector argument of :is() / :where() / :not(), which may hold combinators (each is matched as a whole).
export function compileSelector(source: string, depth = 0, complex = false): any {
  const compounds = splitComplex(String(source));
  if (compounds.length <= 1) return compileCompound(source, depth);
  // Combinators inside :is()/:where() are not modeled.
  if (depth > 0 && !complex) throw new Error(`Unsupported selector: ${source}`);
  const compiled = compounds.map(c => ({ ...compileCompound(c.text, depth), combinator: c.combinator }));
  for (const c of compiled.slice(0, -1)) if (c.state || c.pseudoElement) throw new Error(`Unsupported selector (a state or pseudo-element before a combinator): ${source}`);
  const subject = compiled.at(-1);
  // chain: from the compound left of the subject outward, each with the combinator that joins it to its right.
  const chain = compiled.slice(0, -1).map((c, i) => ({ compound: c, combinator: compiled[i + 1].combinator })).reverse();
  return { ...subject, source, specificity: compiled.reduce((a, c) => combine(a, c.specificity), [0, 0, 0]), chain, combinator: undefined };
}
function compileCompound(source: string, depth = 0): any {
  if (depth > 8 || !source.trim()) throw new Error('Selector nesting limit or empty selector');
  let rest = source.trim(), specificity = [0, 0, 0], pseudoElement, state, host = false;
  const parts = [];
  const tag = rest.match(/^(?:[a-zA-Z][\w-]*|\*)/);
  if (tag) {
    parts.push({ kind: 'tag', value: tag[0].toLowerCase() });
    if (tag[0] !== '*') specificity[2]++;
    rest = rest.slice(tag[0].length);
  }
  while (rest) {
    // :host / :host(<compound>) in a shadow tree's stylesheet: its host (featureless: nothing else in the compound
    // matches it). :host-context() is not modeled.
    const hostMatch = compileScope ? rest.match(/^:host(?![\w-])(\()?/i) : null;
    if (hostMatch) {
      let end = hostMatch[0].length, compound;
      if (hostMatch[1]) {
        let level = 1;
        while (end < rest.length && level) { if (rest[end] === '(') level++; if (rest[end] === ')') level--; end++; }
        if (level) throw new Error(`Unclosed selector function: ${source}`);
        compound = inTreeScope(undefined, () => compileCompound(rest.slice(hostMatch[0].length, end - 1), depth + 1));
        if (compound.state || compound.pseudoElement) throw new Error(`Unsupported selector: ${source}`);
      }
      parts.push({ kind: 'host', scope: compileScope, ...(compound ? { compound } : {}) });
      specificity = combine(combine(specificity, [0, 1, 0]), compound?.specificity ?? [0, 0, 0]);
      host = true; rest = rest.slice(end); continue;
    }
    const token = rest.match(/^([.#])([a-zA-Z_][\w-]*)/);
    if (token) {
      parts.push({ kind: token[1] === '.' ? 'class' : 'id', value: token[2] });
      specificity[token[1] === '.' ? 1 : 0]++; rest = rest.slice(token[0].length); continue;
    }
    // :disabled / :enabled (a form control's own disabled attribute, or a disabled fieldset around it: box.disabled).
    const enabledness = rest.match(/^:(disabled|enabled)(?![\w-])/i);
    if (enabledness) { parts.push({ kind: 'disabled', value: enabledness[1].toLowerCase() === 'disabled' }); specificity[1]++; rest = rest.slice(enabledness[0].length); continue; }
    // :any-link and :link: an a or area with href (measured in Chromium, Firefox and WebKit, an empty href too). Links are
    // taken as unvisited, so :link is :any-link; a :link rule that changes the layout is kept Unknown (parseLayoutCSS).
    // :placeholder-shown: a text field or textarea with a placeholder attribute (an empty one too) and no value, in the
    // initial state (typing hides it: a :placeholder-shown rule that changes the layout is kept Unknown, parseLayoutCSS).
    // :required / :optional (measured in Chromium, Firefox and WebKit): see requiredMatches.
    // :read-write / :read-only (measured in Chromium, Firefox and WebKit): see readWrite.
    // :lang(tag): the element's language (the nearest lang attribute) is the tag or starts with tag- (case-insensitive;
    // measured in Chromium, Firefox and WebKit). One plain tag only; extended matching (zh-TW against zh-Hant-TW) differs.
    // :dir(ltr | rtl): the directionality from the dir attributes (not the CSS direction; measured in three browsers).
    const dir = rest.match(/^:dir\(\s*(ltr|rtl)\s*\)/i);
    if (dir) { parts.push({ kind: 'dir', value: dir[1].toLowerCase() }); specificity[1]++; rest = rest.slice(dir[0].length); continue; }
    const lang = rest.match(/^:lang\(\s*([A-Za-z][A-Za-z0-9-]*)\s*\)/);
    if (lang) { parts.push({ kind: 'lang', value: lang[1].toLowerCase() }); specificity[1]++; rest = rest.slice(lang[0].length); continue; }
    const rw = rest.match(/^:(read-write|read-only)(?![\w-])/i);
    if (rw) { parts.push({ kind: 'read-write', value: rw[1].toLowerCase() === 'read-write' }); specificity[1]++; rest = rest.slice(rw[0].length); continue; }
    const req = rest.match(/^:(required|optional)(?![\w-])/i);
    if (req) { parts.push({ kind: 'required', value: req[1].toLowerCase() === 'required' }); specificity[1]++; rest = rest.slice(req[0].length); continue; }
    const shown = rest.match(/^:placeholder-shown(?![\w-])/i);
    if (shown) { parts.push({ kind: 'placeholder-shown' }); specificity[1]++; rest = rest.slice(shown[0].length); continue; }
    const link = rest.match(/^:(any-link|link)(?![\w-])/i);
    if (link) { parts.push({ kind: 'link', name: link[1].toLowerCase() }); specificity[1]++; rest = rest.slice(link[0].length); continue; }
    const root = rest.match(/^:root(?![\w-])/i);
    if (root) { parts.push({ kind: 'root' }); specificity[1]++; rest = rest.slice(root[0].length); continue; }
    // A trailing user-action state (paint-only rules; see parseLayoutCSS).
    // (:visited: never set by the analysis — links are taken as unvisited — so its rules only repaint a state not checked.)
    // (:target likewise: the analysis takes the URL to have no fragment.)
    // It may stand anywhere in the compound (.btn:hover:not([disabled])); one state per compound.
    const action = rest.match(/^:(hover|active|focus|focus-visible|focus-within|checked|visited|target)(?![\w(-])/i);
    if (action && !state && !/^::?(?:before|after)$/i.test(rest.slice(action[0].length)) && !(action[1].toLowerCase() === 'checked' && /^::?(?:before|after)$/i.test(rest.slice(action[0].length)))) { state = action[1].toLowerCase(); specificity[1]++; rest = rest.slice(action[0].length); continue; }
    // :checked::before / :checked::after: the generated check mark of a custom checkbox.
    const checkedMark = rest.match(/^:checked::?(before|after)$/i);
    if (checkedMark) { state = 'checked'; pseudoElement = checkedMark[1].toLowerCase(); specificity[1]++; specificity[2]++; rest = ''; continue; }
    const pseudo = rest.match(/^::?(before|after)$/i) ?? rest.match(/^::(placeholder|marker|first-letter|first-line|selection)$/i);
    if (pseudo) { pseudoElement = pseudo[1].toLowerCase(); specificity[2]++; rest = ''; continue; }
    // Attribute selectors: [a], [a=v], [a~=v], [a|=v], [a^=v], [a$=v], [a*=v], with the i/s flags.
    const attribute = rest.match(/^\[\s*([a-zA-Z_][\w:-]*)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]"']+))\s*([iIsS])?\s*)?\]/);
    if (attribute) {
      parts.push({ kind: 'attribute', name: attribute[1].toLowerCase(), ...(attribute[2] ? { operator: attribute[2], value: attribute[3] ?? attribute[4] ?? attribute[5], insensitive: /i/i.test(attribute[6] ?? '') } : {}) });
      specificity[1]++; rest = rest.slice(attribute[0].length); continue;
    }
    // Structural pseudo-classes over the element siblings (class specificity).
    const structural = rest.match(/^:(first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|empty)(?![\w-(])/i);
    if (structural) { parts.push({ kind: 'structural', name: structural[1].toLowerCase() }); specificity[1]++; rest = rest.slice(structural[0].length); continue; }
    const nth = rest.match(/^:(nth-child|nth-last-child|nth-of-type|nth-last-of-type)\(\s*([^()]*?)\s*\)/i);
    if (nth) {
      // F70: An+B of S (nth-child / nth-last-child): only the siblings matching S are counted (measured in Chromium,
      // Firefox and WebKit); the specificity adds S's most specific selector.
      const [, an, of] = nth[2].match(/^(.*?)(?:\s+of\s+(.+))?$/i)!;
      const formula = parseNth(an);
      if (!formula || (of && !/^nth-(?:last-)?child$/i.test(nth[1]))) throw new Error(`Unsupported selector: ${source}`);
      const ofList = of ? of.split(',').map((x: string) => compileSelector(x.trim())) : undefined;
      if (ofList?.some((x: Selector) => x.state || x.pseudoElement || x.chain)) throw new Error(`Unsupported selector: ${source}`);
      parts.push({ kind: 'structural', name: nth[1].toLowerCase(), ...formula, ...(ofList ? { of: ofList } : {}) }); specificity[1]++;
      if (ofList) { const top = ofList.map((x: Selector) => x.specificity).sort((a: any, b: any) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0]; specificity = specificity.map((v, i) => v + top[i]); }
      rest = rest.slice(nth[0].length); continue;
    }
    // :has(relative list): an argument is a compound with an optional leading combinator (descendant by default), and
    // may go further down through > and descendant combinators (steps), each step matched below the one before.
    const has = rest.match(/^:has\(/i);
    if (has) {
      let level = 1, end = has[0].length;
      while (end < rest.length && level) { if (rest[end] === '(') level++; if (rest[end] === ')') level--; end++; }
      if (level) throw new Error(`Unclosed selector function: ${source}`);
      const relative = postcss.list.comma(rest.slice(has[0].length, end - 1)).map((arg): any => {
        const m = arg.trim().match(/^([>+~])?\s*(.*)$/s);
        const pieces = splitComplex(m![2]);
        // Sibling combinators after the leading one are not modeled.
        if (pieces.slice(1).some(p => !['>', ' '].includes(p.combinator!))) throw new Error(`Unsupported selector (:has() goes down with > and descendant combinators only): ${source}`);
        const compiled = pieces.map((p): any => compileSelector(p.text, depth + 1));
        if (compiled.some((c: Selector) => c.state || c.pseudoElement || c.chain?.length || c.parts.some((p: SelectorPart) => p.kind === 'has'))) throw new Error(`Unsupported selector (:has() takes compounds without states here): ${source}`);
        const steps = compiled.slice(1).map((selector: Selector, k) => ({ combinator: pieces[k + 1].combinator, selector }));
        return { combinator: m![1] ?? ' ', selector: compiled[0], ...(steps.length ? { steps } : {}), specificity: compiled.reduce((a: number[], c: Selector) => combine(a, c.specificity), [0, 0, 0]) };
      });
      parts.push({ kind: 'has', relative, choices: relative.flatMap((r: any) => [r.selector, ...(r.steps ?? []).map((step: { combinator: string; selector: Selector }) => step.selector)]) });
      specificity = combine(specificity, relative.reduce((best: number[], r: any) => greaterRank(r.specificity, best) ? r.specificity : best, [0, 0, 0]));
      rest = rest.slice(end); continue;
    }
    // :not(list): matches when no argument does; its specificity is its most specific argument's. States and
    // pseudo-elements inside it are not modeled.
    const not = rest.match(/^:not\(/i);
    if (not) {
      let level = 1, end = not[0].length;
      while (end < rest.length && level) { if (rest[end] === '(') level++; if (rest[end] === ')') level--; end++; }
      if (level) throw new Error(`Unclosed selector function: ${source}`);
      const choices = postcss.list.comma(rest.slice(not[0].length, end - 1)).map((s): any => compileSelector(s, depth + 1, true));
      if (choices.some((c: Selector) => c.state || c.pseudoElement)) throw new Error(`Unsupported selector (a state or pseudo-element inside :not()): ${source}`);
      parts.push({ kind: 'not', choices });
      specificity = combine(specificity, choices.reduce((best: number[], c: Selector) => greaterRank(c.specificity, best) ? c.specificity : best, [0, 0, 0]));
      rest = rest.slice(end); continue;
    }
    const fn = rest.match(/^:(where|is)\(/i);
    if (fn) {
      let level = 1, end = fn[0].length;
      while (end < rest.length && level) { if (rest[end] === '(') level++; if (rest[end] === ')') level--; end++; }
      if (level) throw new Error(`Unclosed selector function: ${source}`);
      // Pseudo-elements are invalid in these forgiving lists, so those branches cannot match.
      const choices = postcss.list.comma(rest.slice(fn[0].length, end - 1)).map((s): any => compileSelector(s, depth + 1, true)).filter(s => !s.pseudoElement);
      parts.push({ kind: 'any', choices });
      if (fn[1].toLowerCase() === 'is') specificity = combine(specificity, choices.reduce((best: number[], s: Selector) => greaterRank(s.specificity, best) ? s.specificity : best, [0, 0, 0]));
      rest = rest.slice(end); continue;
    }
    throw new Error(`Unsupported selector: ${source}`);
  }
  // The host is featureless: a compound with :host and anything else never matches it.
  if (host && parts.some(p => p.kind !== 'host')) parts.push({ kind: 'never' });
  return { source, parts, specificity, pseudoElement, ...(state ? { state } : {}), ...(compileScope !== undefined && !host ? { treeScope: compileScope } : {}) };
}
/** `state` is the set of user-action states that hold (e.g. focus): a state selector matches only then. */
/**
 * @scope: the number of generations from box up to the nearest ancestor matching the scope root, or null when none
 * does. Without the whole ancestor chain (a component root whose page is not known) the answer is not known.
 */
export function scopeProximity(selector: Selector, box: Box, state: Set<string> | undefined): number | null {
  // :scope / & alone: the root itself (matches() has checked box against the root's selector).
  if (selector.scopeMode === 'self') return 0;
  // :scope > x / & > x: the parent is a root, and x is not a limit.
  if (selector.scopeMode === 'child') {
    const p = box[PARENT];
    if (!p) { if (!box.documentRoot) throw Object.assign(new Error(`@scope (${selector.scope!.source}): whether the parent of ${box.label ?? box.tag} is a scope root is not known`), { code: 'U_LAYOUT_SELECTOR' }); return null; }
    if (p.anonymous || !matches(selector.scope!, p, new Set())) return null;
    return selector.scope!.limit && matches(selector.scope!.limit, box, new Set()) ? null : 1;
  }
  // The elements from box up to (not including) the candidate root: a limit among them puts box outside that root's
  // scope (and outside every root above it, which the limit is also below).
  const path = [box];
  let distance = 1, p = box[PARENT], last = box;
  const limited = () => selector.scope!.limit && path.some(e => !e.anonymous && matches(selector.scope!.limit!, e, new Set()));
  for (; p; p = p[PARENT], distance++) { if (!p.anonymous && matches(selector.scope!, p, new Set())) { if (!limited()) return distance; } path.push(p); last = p; }
  if (!last.documentRoot) throw Object.assign(new Error(`@scope (${selector.scope!.source}): whether ${box.label ?? box.tag} is inside a scope root depends on ancestors that are not known`), { code: 'U_LAYOUT_SELECTOR' });
  return null;
}
export function matches(selector: any, box: Box, state?: any): any {
  if (typeof selector === 'string') selector = compileSelector(selector);
  if (box.anonymous) return false; // anonymous boxes are not elements
  // A generated box is not among its element's siblings and holds none of its children: its rules are about the element.
  if (box.pseudo) { if (!box.origin) throw new Error(`${box.label}: a generated box without its element`); box = box.origin; }
  if (selector.scope && (!compoundMatches(selector, box) || scopeProximity(selector, box, state) === null)) return false;
  // ::before/::after rules apply only to that pseudo-element (state '::before'), and other rules not to it.
  const pseudo = [...(state ?? [])].find(s => s === '::before' || s === '::after' || s === '::placeholder' || s === '::marker' || s === '::first-letter' || s === '::first-line');
  if (selector.pseudoElement ? `::${selector.pseudoElement}` !== pseudo : pseudo) return false;
  if (selector.state && !state?.has(selector.state)) return false;
  return compoundMatches(selector, box) && (!selector.chain || related(selector.chain, 0, box));
}
// Tags left out of the sibling lists while `ignoringSiblings` runs (F33: would the selector match without them?).
let skippedTags: any = null;
/** Runs fn with siblings of these tags left out of :nth-child / :first-child / :last-child / + / ~ (a what-if). */
export function ignoringSiblings(tags: Set<string>, fn: any): any { const before = skippedTags; skippedTags = tags; try { return fn(); } finally { skippedTags = before; } }
const kept = (child: Box) => !child.anonymous && !child.pseudo && !skippedTags?.has(child.tag);
const elementSiblings = (box: Box) => box.slotIndex !== undefined ? slottedChildren(domParent(box)).filter(kept) : (box[PARENT]?.children ?? []).filter(kept);
function related(chain: { compound: Selector; combinator: string }[], i: number, box: Box) {
  if (i >= chain.length) return true;
  const { compound, combinator } = chain[i];
  return neighbors(box, combinator).some((c: Box) => compoundMatches(compound, c) && related(chain, i + 1, c));
}
/** The elements a combinator reaches from a box: its parent (>), ancestors (descendant), previous sibling (+) or earlier siblings (~). */
export function neighbors(box: Box, combinator: string): any {
  if (combinator === '>') { const p = domParent(box); return p ? [p] : []; }
  if (combinator === ' ') { const out = []; for (let p = domParent(box); p; p = domParent(p)) out.push(p); return out; }
  const siblings = elementSiblings(box), at = siblings.findIndex((s: Box) => s === box || s.path === box.path);
  const before = at > 0 ? siblings.slice(0, at) : [];
  return combinator === '+' ? before.slice(-1) : before.reverse();
}
const placeholderFieldTypes = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);
export const placeholderField = (box: Box): boolean => box.tag === 'textarea' || (box.tag === 'input' && placeholderFieldTypes.has(box.inputType!));
// The initial value is empty: an input with no value (or value=""), a textarea with no text (its one leading newline is
// dropped by the parser; any other whitespace is a value, and is told apart by the engine).
export const placeholderShown = (box: Box): boolean => placeholderField(box) && box.placeholderAttr === true && (box.tag === 'input' ? (box.value === undefined || box.value === '') : !box.text && !box.whitespace && !box.textContent && !(box.inline ?? []).length);
// :required holds for a select, a textarea or an input of a type that takes required, with the attribute (readonly and
// disabled ones too). :optional holds for the other inputs, selects and textareas — except that on an input of a type
// that ignores required (hidden, range, color and the buttons) and on a button Firefox does not match it and Chromium and
// WebKit do: those are 'divergent', matched only while the engine asks what would match there (optionalDivergence).
const requiredBarred = new Set(['hidden', 'range', 'color', 'submit', 'reset', 'button', 'image']);
export const requiredCapable = (box: Box): boolean => ['select', 'textarea'].includes(box.tag) || (box.tag === 'input' && !requiredBarred.has(box.inputType!));
export const optionalDivergent = (box: Box): boolean => box.tag === 'button' || (box.tag === 'input' && requiredBarred.has(box.inputType!));
let divergentOptional = false;
export function optionalDivergence(fn: any): any { const before = divergentOptional; divergentOptional = true; try { return fn(); } finally { divergentOptional = before; } }
// What would match were the box a form field (required or not as asked): the engine's F50 what-if, keeping tag selectors.
let fieldWhatIf = false;
export function asFormField(fn: any): any { const before = fieldWhatIf; fieldWhatIf = true; try { return fn(); } finally { fieldWhatIf = before; } }
function requiredMatches(box: Box, required: boolean) {
  if (fieldWhatIf) return true;
  if (required) return requiredCapable(box) && box.nativeStates?.required === true;
  if (optionalDivergent(box)) return divergentOptional;
  return requiredCapable(box) && box.nativeStates?.required !== true;
}
// :read-write holds for a textarea or a text-like input that is neither readonly nor disabled (a disabled fieldset's too);
// every other element is :read-only. A contenteditable element, a dynamic disabled state and input types not measured
// are 'unknown' (the engine reports Unknown where a :read-write / :read-only rule could select them).
const editableTypes = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date']);
const unmeasuredTypes = new Set(['datetime-local', 'month', 'time', 'week', 'dynamic']);
export function readWriteKnown(box: Box): boolean {
  if (box.contentEditable !== undefined || box.attributes?.contenteditable !== undefined) return false;
  if (box.tag === 'input' && unmeasuredTypes.has(box.inputType!)) return false;
  if ((box.tag === 'textarea' || box.tag === 'input') && (box.disabled === 'dynamic')) return false;
  return true;
}
let editableWhatIf = false;
export function asEditable(fn: any): any { const before = editableWhatIf; editableWhatIf = true; try { return fn(); } finally { editableWhatIf = before; } }
export function readWrite(box: Box): boolean {
  if (editableWhatIf) return true;
  const field = box.tag === 'textarea' || (box.tag === 'input' && editableTypes.has(box.inputType!));
  return field && box.nativeStates?.readonly !== true && box.nativeStates?.disabled !== true && box.disabled !== true;
}
// The language of a box: its nearest lang attribute ('' for lang=""), or undefined where none is in the tree.
export function languageOf(box: Box): string | undefined { for (let b = box; b; b = b[PARENT]) if (b.lang !== undefined) return b.lang; return undefined; }
// true / false, or 'unknown' (a dynamic lang, no lang in the tree of a component, or extended matching).
export function langMatches(box: Box, tag: string): string | boolean {
  const lang = languageOf(box);
  if (lang === '<dynamic>' || lang === 'dynamic') return 'unknown';
  if (lang === undefined) { let root = box; while (root[PARENT]) root = root[PARENT]; return root.documentRoot ? false : 'unknown'; }
  const l = lang.toLowerCase();
  if (l === tag || l.startsWith(`${tag}-`)) return true;
  if (tag.includes('-') && l.split('-')[0] === tag.split('-')[0]) return 'unknown';
  return false;
}
// 'ltr' / 'rtl' from the nearest dir attribute (ltr at the document root when there is none), or 'unknown' (dir=auto,
// a dynamic dir, an invalid value — the engine leaves those Unknown — or no dir in a component's tree).
export function directionality(box: Box): any {
  for (let b = box; b; b = b[PARENT]) if (b.dirAttr !== undefined) return ['ltr', 'rtl'].includes(b.dirAttr) ? b.dirAttr : 'unknown';
  let root = box; while (root[PARENT]) root = root[PARENT];
  return root.documentRoot ? 'ltr' : 'unknown';
}
export const isLink = (box: Box): boolean => (box.tag === 'a' && box.href !== undefined) || (box.tag === 'area' && (box.href !== undefined || box.attributes?.href !== undefined));
/** The compound (tag, classes, id, :root, :is/:where) alone, ignoring states, pseudo-elements and combinators. */
export function compoundMatches(selector: any, box: Box): any {
  if (box.anonymous) return false;
  if (selector.treeScope !== undefined && scopeOf(box) !== selector.treeScope) return false;
  return selector.parts.every((part: SelectorPart) => part.kind === 'never' ? false : part.kind === 'host' ? box.shadowScope === part.scope && (!part.compound || compoundMatches(part.compound, box)) : part.kind === 'tag' ? part.value === '*' || box.tag === part.value :
    part.kind === 'class' ? box.classes.includes(part.value) : part.kind === 'id' ? box.id === part.value :
    part.kind === 'root' ? box.documentRoot === true : part.kind === 'link' ? isLink(box) : part.kind === 'placeholder-shown' ? placeholderShown(box) : part.kind === 'required' ? requiredMatches(box, part.value) : part.kind === 'read-write' ? readWrite(box) === part.value : part.kind === 'lang' ? langMatches(box, part.value) === true : part.kind === 'dir' ? directionality(box) === part.value : part.kind === 'disabled' ? ['button', 'input', 'select', 'textarea', 'fieldset', 'option', 'optgroup'].includes(box.tag) && (box.disabled === true) === part.value : part.kind === 'path' ? box.path === part.value :
    part.kind === 'attribute' ? attributeMatches(part as any, box) : part.kind === 'structural' ? structuralMatches(part, box) : part.kind === 'has' ? hasMatches(part, box) : part.kind === 'not' ? !part.choices!.some((choice: Selector) => matches(choice, box)) :
    part.choices!.some((choice: Selector) => matches(choice, box)));
}
// An+B: odd, even, An+B, B (no "of S").
function parseNth(text: string) {
  const t = text.replace(/\s+/g, '').toLowerCase();
  if (t === 'odd') return { a: 2, b: 1 };
  if (t === 'even') return { a: 2, b: 0 };
  let m = t.match(/^([+-]?\d*)n([+-]\d+)?$/);
  if (m) return { a: m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]), b: Number(m[2] ?? 0) };
  m = t.match(/^[+-]?\d+$/);
  return m ? { a: 0, b: Number(t) } : null;
}
const nthHolds = ({ a, b }: { a: number; b: number }, index: number) => a === 0 ? index === b : (index - b) / a >= 0 && Number.isInteger((index - b) / a);
/** The element siblings of a box (with it), or null when its parent is not in the tree (a component root). */
function siblingsOf(box: Box) {
  if (box.slotIndex !== undefined) return slottedChildren(domParent(box)).filter(kept);
  const parent = box[PARENT];
  if (!parent) return box.documentRoot ? [box] : null;
  const list = (parent.children ?? []).some((c: Box) => c === box || c.path === box.path) ? parent.children : (parent.inline ?? []);
  return list.filter(kept);
}
function structuralMatches(part: SelectorPart, box: Box) {
  if (part.name === 'empty') return !box.text && !box.whitespace && !box.svgHasContent && !box.svgTree?.length && !(box.children ?? []).some(c => !c.pseudo) && !(box.inline ?? []).length;
  const all = siblingsOf(box);
  if (!all) return false; // reported by unknownMatches
  if (part.of && !part.of.some((sel: Selector) => matches(sel, box))) return false;
  const list = /of-type/.test(part.name) ? all.filter((s: Box) => s.tag === box.tag) : part.of ? all.filter((s: Box) => part.of.some((sel: Selector) => matches(sel, s))) : all;
  const at = list.findIndex((s: Box) => s === box || s.path === box.path), from = at + 1, fromEnd = list.length - at;
  switch (part.name) {
    case 'first-child': case 'first-of-type': return from === 1;
    case 'last-child': case 'last-of-type': return fromEnd === 1;
    case 'only-child': case 'only-of-type': return list.length === 1;
    case 'nth-child': case 'nth-of-type': return nthHolds(part as any, from);
    default: return nthHolds(part as any, fromEnd);
  }
}
// (A host's children are its own, slotted ones; a slot's, its own content only where nothing is assigned to it.)
const elementChildren = (box: Box) => (box.shadowScope ? slottedChildren(box) : [...(box.children ?? []), ...(box.inline ?? [])].filter(child => scopeOf(child) === scopeOf(box))).filter(child => !child.anonymous && !child.pseudo);
const descendants = (box: Box): any => elementChildren(box).flatMap((child): any => [child, ...descendants(child)]);
function hasMatches(part: SelectorPart, box: Box) {
  // The rest of an argument below an element it matched: each step a child (>) or a descendant of the one before.
  const below = (element: Box, steps: { combinator: string; selector: Selector }[]) => !steps.length || (steps[0].combinator === '>' ? elementChildren(element) : descendants(element)).some((d: Box) => matches(steps[0].selector, d) && below(d, steps.slice(1)));
  return part.relative.some(({ combinator, selector, steps = [] }: { combinator: string; selector: Selector; steps?: { combinator: string; selector: Selector }[] }) => {
    const found = (d: Box) => matches(selector, d) && below(d, steps);
    if (combinator === ' ') return descendants(box).some(found);
    if (combinator === '>') return elementChildren(box).some(found);
    const all = siblingsOf(box);
    if (!all) return false; // reported by dynamicAttributeTests
    const later = all.slice(all.findIndex((s: Box) => s === box || s.path === box.path) + 1);
    return (combinator === '+' ? later.slice(0, 1) : later).some(found);
  });
}
// An adapter renders a dynamic attribute value as this placeholder: a value test against it is not known.
export const isDynamicAttributeValue = (value: unknown): boolean => value === undefined || value === 'dynamic';
function attributeMatches(part: { kind: string; name: string; operator?: string; value?: string; insensitive?: boolean }, box: Box) {
  const attributes = box.attributes ?? {};
  if (!Object.hasOwn(attributes, part.name)) return false;
  if (!part.operator) return true;
  const raw = attributes[part.name];
  // Not known: treated as no match here; dynamicAttributeTests reports it (the analysis is Unknown).
  if (isDynamicAttributeValue(raw)) return false;
  const fold = (v: string) => part.insensitive ? v.toLowerCase() : v, have = fold(String(raw)), want = fold(part.value!);
  switch (part.operator) {
    case '=': return have === want;
    case '~=': return want !== '' && !/\s/.test(want) && have.split(/\s+/).includes(want);
    case '|=': return have === want || have.startsWith(`${want}-`);
    case '^=': return want !== '' && have.startsWith(want);
    case '$=': return want !== '' && have.endsWith(want);
    case '*=': return want !== '' && have.includes(want);
  }
  return false;
}

/** The value tests of a selector (any compound, :is/:where/:not arguments) on an attribute that is dynamic on this
 * box, where the compound's other parts match it: whether the rule applies is not known. */
export function dynamicAttributeTests(selector: Selector, box: Box): any[] {
  const root = !box[PARENT] && !box.documentRoot;
  const attributeTest = (part: SelectorPart) => part.kind === 'attribute' && part.operator && Object.hasOwn(box.attributes ?? {}, part.name) && isDynamicAttributeValue(box.attributes![part.name]);
  // A component root's position among its siblings: tested only where the root is the subject of a selector without
  // combinators (with a combinator, the root matches only through elements outside the tree anyway).
  const structuralTest = (part: SelectorPart, subjectOnly: boolean) => ((part.kind === 'structural' && part.name !== 'empty') || (part.kind === 'has' && part.relative.some((r: { combinator: string; selector: Selector; specificity: number[] }) => ['+', '~'].includes(r.combinator)))) && root && subjectOnly;
  const out: SelectorPart[] = [];
  const visit = (sel: Selector, subjectOnly: boolean) => {
    const compounds = [sel, ...(sel.chain ?? []).map((link: { compound: Selector; combinator: string }) => link.compound)];
    compounds.forEach((compound, k) => {
      const alone = subjectOnly && k === 0 && !sel.chain?.length;
      for (const part of compound.parts) if (part.choices) part.choices.forEach((choice: Selector) => visit(choice, alone));
      const unknown = (part: SelectorPart) => attributeTest(part) || structuralTest(part, alone);
      const tests = compound.parts.filter(unknown);
      if (tests.length && compound.parts.filter((part) => !unknown(part) && !part.choices && !['structural', 'has'].includes(part.kind)).every((part: SelectorPart) => compoundMatches({ parts: [part] }, box))) out.push(...tests);
    });
  };
  visit(selector, true);
  return out;
}
