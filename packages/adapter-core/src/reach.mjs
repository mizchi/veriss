// ADR-0031 stage 5: which rules of a stylesheet may style a set of elements (a child's, or the children passed), known
// by their tags and classes. A summary is made with the CSS of its own analysis; a rule that was not applied there, or
// that matches by the element's ancestors or siblings (which differ where the child is placed), may style it otherwise.
// Read from the subject (the last compound selector): a tag or a class it names that no element has rules it out; an
// id, an attribute or a pseudo-class does not (it may match).
import { cssRules } from 'veriss/component-summary';

// The compounds of a complex selector and whether a combinator joins any (outside parentheses and brackets).
const compoundsOf = selector => {
  const out = [];
  let depth = 0, cur = '', quote = null;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) { cur += c; if (c === '\\') cur += selector[++i] ?? ''; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '\\') { cur += c + (selector[++i] ?? ''); continue; }
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(c)) { if (cur) out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
};
// A pseudo-class that reads the element's place among others (its ancestors, siblings or descendants).
const structural = /:(?:has|nth-child|nth-last-child|nth-of-type|nth-last-of-type|first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|empty|root|scope|host|host-context|global|deep|slotted|is|where|not|matches|-webkit-any|-moz-any)\b/i;
const unescape = s => s.replace(/\\([0-9a-fA-F]{1,6}\s?|.)/g, (_, x) => /^[0-9a-fA-F]/.test(x) && x.trim().length > 1 ? String.fromCodePoint(parseInt(x, 16)) : x.trim() || x);
// The tag and classes a compound requires (null for its tag where any may match).
// A compound without its attribute selectors and its pseudo-classes and pseudo-elements, their arguments whole (nested
// parentheses balanced): what an argument names is not required of the element (:not(.x), :is(.a, .b)).
const withoutPseudo = compound => {
  let out = '', depth = 0, quote = null;
  for (let i = 0; i < compound.length; i++) {
    const c = compound[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (depth) { if (c === '"' || c === "'") quote = c; else if (c === '\\') i++; else if (c === '(') depth++; else if (c === ')') depth--; continue; }
    if (c === '\\') { out += c + (compound[++i] ?? ''); continue; }
    if (c === '[') { const close = compound.indexOf(']', i); i = close < 0 ? compound.length : close; continue; }
    if (c === ':') {
      let j = i + 1;
      if (compound[j] === ':') j++;
      while (j < compound.length && /[\w-]/.test(compound[j])) j++;
      if (compound[j] === '(') depth = 1;
      i = j - (compound[j] === '(' ? 0 : 1);
      continue;
    }
    out += c;
  }
  return out;
};
const required = compound => {
  const bare = withoutPseudo(compound);
  const tag = /^(?:[\w-]+\|)?([a-zA-Z][\w-]*)/.exec(bare)?.[1]?.toLowerCase() ?? null;
  const classes = [...bare.matchAll(/\.((?:\\.|[\w-])+)/g)].map(m => unescape(m[1]));
  return { tag, classes };
};
// (:root as the subject is the html element, which no component renders. Inside :is() or :not() it says less.)
const rootOnly = compound => { let flat = compound.replace(/\\./g, '_').replace(/"[^"]*"|'[^']*'/g, '_'), before; do { before = flat; flat = flat.replace(/\([^()]*\)|\[[^\]]*\]/g, ''); } while (flat !== before); return /:root(?![\w-])/i.test(flat); };
const matches = (compound, e) => {
  if (rootOnly(compound)) return false;
  const { tag, classes } = required(compound);
  return (!tag || e.tag === tag) && classes.every(c => e.classes.includes(c));
};
/**
 * The selectors of a stylesheet's rules (or of a list of cssRules) whose subject may match one of the elements ({tag, classes}). shared: the keys
 * of the rules the elements were analysed with (cssRules): such a rule is taken only where it matches by the element's
 * ancestors or siblings (a combinator, a structural pseudo-class), which differ where they are placed; any other rule
 * was not applied to them. (contextualOnly: every rule is taken as shared.)
 */
export function reachingRules(css, elements, { contextualOnly = false, shared = null } = {}) {
  const known = shared ? new Set(shared) : null;
  // (An element of a child's own child carries the rules it was analysed with, analysedWith: shared for it alone.)
  const own = elements.map(e => ({ e, analysed: e.analysedWith ? new Set(e.analysedWith) : null }));
  return [...new Set((Array.isArray(css) ? css : cssRules(css)).filter(({ selector, key }) => {
    const compounds = compoundsOf(selector);
    if (!compounds.length) return false;
    const contextual = compounds.length > 1 || structural.test(selector);
    return own.some(({ e, analysed }) => matches(compounds.at(-1), e) && (contextual || !(contextualOnly || known?.has(key) || analysed?.has(key))));
  }).map(r => r.selector))];
}
reachingRules.keys = css => cssRules(css).map(r => r.key);
