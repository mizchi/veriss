import { matches, compileSelector } from './selectors.ts';
import type {Box} from './types.ts';
import type { Decl, Rule } from './types.ts';
// ADR-0031: the boxes veriss/component-summary puts where a child component's root goes (veriss-child) and where a
// component renders its children (veriss-slot). They are not in the DOM: block boxes (display: block before any rule)
// that no stylesheet means to style, so selector checks leave them out and the rules that reach them are reported
// (placeholderRules) for component-summary to judge.
export const placeholderTags: Set<string> = new Set(['veriss-child', 'veriss-slot']);
export const isPlaceholder = (box: Box): boolean => placeholderTags.has(box?.tag);

const paints = /^(?:color|background(?:-(?:color|image|position(?:-[xy])?|size|repeat|attachment|origin|clip))?|box-shadow|text-shadow|text-decoration(?:-[a-z]+)*|outline-(?:color|style)|border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-color|cursor|caret-color|accent-color|pointer-events|user-select|opacity|--.*)$/;
/** Whether a property only paints: its value moves no box. */
export const paintsOnly = (property: string): boolean => paints.test(property);

// Every author rule that reaches a placeholder box, in any state, its pseudo-elements included (a ::before with content
// adds a box inside it), with the declarations it writes. (Not a style attribute: a placeholder's is veriss's own, the
// height it gives a slot.)
const states = [undefined, ...['::before', '::after', '::marker', '::first-letter', '::first-line'].map(s => new Set([s]))];
export function placeholderRules(rules: Rule[], boxes: Box[]): any[] {
  const out: any[] = [];
  const targets = boxes.filter(box => isPlaceholder(box) && !box.anonymous && !box.pseudo);
  if (!targets.length) return out;
  for (const rule of rules.filter((rule: Rule) => !rule.attached)) for (const selector of rule.selectors ?? []) {
    let compiled = selector;
    try { if (typeof selector === 'string') compiled = compileSelector(selector); } catch { continue; }
    for (const box of targets) {
      // (A match that cannot be decided, a dynamic attribute value, counts as reaching the box.)
      const reaches = states.some(state => { try { return matches(compiled, box, compiled.state ? new Set([...(state ?? []), compiled.state]) : state); } catch { return true; } });
      if (reaches) out.push({ path: box.path, tag: box.tag, selector: compiled.source ?? String(selector), file: rule.file, line: rule.line,
        declarations: (rule.declarations ?? []).map((d: Decl) => ({ property: d.property, value: d.value })) });
    }
  }
  return out;
}
