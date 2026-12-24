// CSS Nesting 1: nested style rules flattened into plain ones, in place, before the stylesheet is read.
//
//   .card { color: red; & .title { … } > .x { … } @media (…) { gap: 0 } margin: 0 }
//     → .card { color: red }  .card .title { … }  .card > .x { … }  @media (…) { .card { gap: 0 } }  .card { margin: 0 }
//
// & is the parent selector; a nested selector without & is relative to it (a descendant, or the combinator it starts
// with). A nested conditional rule (@media, @supports, @container) wraps a rule of the parent selector. Declarations
// after a nested rule are a rule of their own that comes after it (CSS Nesting's nested declarations rule), so the order
// of appearance is kept. & means :is(parent list), whose specificity is the largest of the list: it is written out per
// parent where that means the same, and kept as :is(...) otherwise. A pseudo-element parent and nesting inside rules
// other than the conditional ones are refused (the caller reports Unknown).
import { compileSelector } from './selectors.ts';

const conditional = new Set(['media', 'supports', 'container']);
const fail = (message: string) => { throw new Error(message); };

function resolve(parents: string[], nested: string[]) {
  const specificities = parents.map((p: string) => { try { return compileSelector(p).specificity.join(','); } catch { return null; } });
  return nested.flatMap((selector: string) => {
    const s = selector.trim();
    if (s.includes('&')) {
      // & is :is(parent list) (checklist C3). Written out per parent, it means the same only when the parents share one
      // specificity and, for a parent with combinators, where & starts the selector once (.x & with parent .a .b is
      // .x :is(.a .b), which .x .a .b would narrow). Otherwise & stays :is(...), whose specificity is the largest.
      const complex = parents.some((p: string) => /[\s>+~]/.test(p.replace(/\([^)]*\)/g, '()').trim()));
      if ((parents.length > 1 && new Set(specificities).size > 1) || (complex && (!s.startsWith('&') || (s.match(/&/g) ?? []).length > 1))) return [s.replace(/&/g, `:is(${parents.join(', ')})`)];
      return parents.map((p: string) => s.replace(/&/g, p));
    }
    // A relative selector: a descendant of the parent, or joined by the combinator it starts with.
    return parents.map((p: string) => `${p} ${s}`);
  });
}

// The plain nodes of one style rule with nested children.
function flattenRule(rule: import('postcss').Rule): any {
  const parents = rule.selectors;
  // Declarations (also inside a nested conditional group rule) apply to a pseudo-element; a nested style rule does not.
  const pseudo = parents.some((p: string) => /::/.test(p));
  const out = [];
  let current: any = null;
  const declarations = () => { if (!current) { current = rule.clone({ nodes: [] }); out.push(current); } return current; };
  for (const node of [...rule.nodes]) {
    if (node.type === 'decl' || node.type === 'comment') { declarations().append(node.clone()); continue; }
    current = null; // declarations after a nested rule start a new rule after it
    if (node.type === 'rule') {
      if (pseudo) fail(`${rule.selector}: nesting under a pseudo-element is not modeled`);
      const nested = node.clone({ selector: resolve(parents, node.selectors).join(', ') });
      out.push(...(nested.nodes.some((n) => n.type !== 'decl' && n.type !== 'comment') ? flattenRule(nested) : [nested]));
    } else if (node.type === 'atrule' && conditional.has(node.name.toLowerCase()) && node.nodes) {
      const inner = rule.clone({ nodes: node.nodes.map((n) => n.clone()) });
      const wrapped = node.clone({ nodes: [] });
      for (const n of flattenRule(inner)) wrapped.append(n);
      out.push(wrapped);
    } else fail(`@${node.name ?? node.type} nested in ${rule.selector} is not modeled`);
  }
  return out.filter(n => n.type !== 'rule' || n.nodes.length);
}

export function flattenNesting(container: import('postcss').AtRule | import('postcss').Root): any {
  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'rule' && node.nodes?.some((n: import('postcss').AtRule | import('postcss').Comment | import('postcss').Declaration | import('postcss').Rule) => n.type !== 'decl' && n.type !== 'comment')) node.replaceWith(...flattenRule(node));
    else if (node.type === 'atrule' && node.nodes && conditional.has(node.name.toLowerCase())) flattenNesting(node);
    else if (node.type === 'atrule' && node.nodes && ['layer', 'scope'].includes(node.name.toLowerCase())) flattenNesting(node);
  }
  return container;
}

