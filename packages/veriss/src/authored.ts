// The constraints an author writes on an element, in one grammar written in either of two places (like style):
//
//   <h3 data-veriss="max-length: 40; chars: '0123456789'; lines: 1">…</h3>
//   @veriss .title { max-length: 40; chars: "0123456789"; lines: 1 }
//
// The grammar and its names are in ./veriss-attribute.ts. Every source an element has is read; two that give one
// name different values are a conflict (an error), not a cascade: a constraint is a statement about the element, so
// two different ones cannot both hold.
//
// An @veriss rule holds at every width and in every state: inside a conditional rule, or with a state or a
// pseudo-element in its selector, it is a syntax error. A declaration that does not parse is an error too, never
// dropped (an unread constraint would leave its text unchecked while it reads as checked). For the same reason an
// attribute veriss read before data-veriss (data-text-max-length, data-noshift, …) is an error naming its replacement.
//
// Browsers ignore an unknown at-rule with its block, and data-* attributes render nothing; stripVerissRules removes
// the rules from a stylesheet for a production build.
import postcss from 'postcss';
import { authoredNames, readDeclarations, readVerissAttribute, retiredAttributes } from './veriss-attribute.ts';

export { authoredNames, readDeclarations };

/** @typedef {import('./veriss-attribute.ts').AuthoredHost} AuthoredHost */
/** @typedef {{ maxLength?: number, characters?: string, lines?: number, host?: AuthoredHost, items?: { min: number, max: number } }} AuthoredContract */

/** The items range of a data-veriss attribute's text (undefined without one; problems are the engine's to report). */
export const authoredItems = (text: string | undefined): { min: number; max: number } | undefined => typeof text === 'string' ? readVerissAttribute(text).values.items as { min: number; max: number } | undefined : undefined;

/** A data-veriss attribute's declaration list. */
export const readAttribute: any = readVerissAttribute;

/** The error message for an attribute veriss no longer reads: the data-veriss to write (HTML-escaped) in its place. */
export const retiredMessage = (attribute: string, value = ''): string => `${attribute} is no longer read: write data-veriss="${retiredAttributes[attribute](value).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" in its place`;

// The keys of the layout's contract (the text names); the other names are read by the modules they belong to.
const contractKeys = new Set(Object.values(authoredNames).filter(n => n.text).map(n => n.key));

/**
 * An element's authored contract from its attributes and the @veriss rules that select it.
 * @param {Record<string, unknown> | undefined} attributes
 * @param {{ source: string, values: AuthoredContract, line?: number, file?: string }[]} rules the matching rules
 * @returns {{ contract: AuthoredContract, problems: { code: 'E_CONTRACT_SYNTAX' | 'E_CONTRACT_CONFLICT', message: string }[] }}
 */
export function authoredContract(attributes: any, rules: any = []): any {
  const sources = [], problems = [];
  for (const [attribute, replacement] of Object.entries(retiredAttributes)) if (attributes && Object.hasOwn(attributes, attribute)) {
    problems.push({ code: 'E_CONTRACT_SYNTAX', message: retiredMessage(attribute, typeof attributes[attribute] === 'string' ? attributes[attribute] : '') });
  }
  if (attributes && typeof attributes['data-veriss'] === 'string') {
    const read = readVerissAttribute(attributes['data-veriss']);
    for (const p of read.problems) problems.push({ code: 'E_CONTRACT_SYNTAX', message: `data-veriss: ${p}` });
    sources.push({ where: 'data-veriss', values: Object.fromEntries(Object.entries(read.values).filter(([key]) => contractKeys.has(key))) });
  }
  for (const rule of rules) sources.push({ where: `@veriss ${rule.source}${rule.line ? ` (${rule.file ?? ''}:${rule.line})` : ''}`, values: rule.values });
  const contract: Record<string, any> = {}, from: Record<string, any> = {};
  for (const { where, values } of sources) for (const [key, value] of Object.entries(values)) {
    if (Object.hasOwn(contract, key) && !same(contract[key], value)) { problems.push({ code: 'E_CONTRACT_CONFLICT', message: `${nameOf(key)} is ${JSON.stringify(contract[key])} in ${from[key]} but ${JSON.stringify(value)} in ${where}` }); continue; }
    contract[key] = value; from[key] ??= where;
  }
  return { contract, problems };
}

export const same = (a: any, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const nameOf = (key: string) => Object.entries(authoredNames).find(([, n]) => n.key === key)?.[0] ?? key;

/** The stylesheet without its @veriss rules (what a production build ships). */
export function stripVerissRules(css: string): string {
  const root = postcss.parse(css);
  root.walkAtRules(rule => { if (rule.name.toLowerCase() === 'veriss') rule.remove(); });
  return root.toString();
}
