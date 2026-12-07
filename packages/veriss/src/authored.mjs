// The constraints an author writes on an element, in one grammar written in either of two places (like style):
//
//   <h3 data-veriss="max-length: 40; chars: '0123456789'; lines: 1">…</h3>
//   @veriss .title { max-length: 40; chars: "0123456789"; lines: 1 }
//
// The older attributes mean the same: data-text-max-length (max-length), data-text-chars (chars), data-text-one-line
// (lines: 1). Every source an element has is read; two that give one name different values are a conflict (an error),
// not a cascade: a constraint is a statement about the element, so two different ones cannot both hold.
//
// An @veriss rule holds at every width and in every state: inside a conditional rule, or with a state or a
// pseudo-element in its selector, it is a syntax error. A declaration that does not parse is an error too, never
// dropped (an unread constraint would leave its text unchecked while it reads as checked).
//
// Browsers ignore an unknown at-rule with its block, and data-* attributes render nothing; stripVerissRules removes
// the rules from a stylesheet for a production build.
import postcss from 'postcss';

/** @typedef {{ mode: 'fill' | 'fit', min?: number, max?: number }} AuthoredHost */
/** @typedef {{ maxLength?: number, characters?: string, lines?: number, host?: AuthoredHost, items?: { min: number, max: number } }} AuthoredContract */

const integer = (min, max) => text => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max ? Number(text) : undefined;
// host: fill | fit | fill <min>px <max>px (min ≤ max).
const host = text => {
  const m = /^(fill|fit)(?:\s+(\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px)?$/i.exec(text.trim());
  if (!m || (m[2] !== undefined && (m[1].toLowerCase() === 'fit' || Number(m[2]) > Number(m[3])))) return undefined;
  return { mode: m[1].toLowerCase(), ...(m[2] !== undefined ? { min: Number(m[2]), max: Number(m[3]) } : {}) };
};
// items: <n> or <min>..<max> (0 ≤ min ≤ max ≤ 1024).
const range = text => { const m = /^(\d+)(?:\s*\.\.\s*(\d+))?$/.exec(text.trim()); if (!m) return undefined; const min = Number(m[1]), max = Number(m[2] ?? m[1]); return min <= max && max <= 1024 ? { min, max } : undefined; };
const string = text => { const m = /^(["'])((?:\\.|(?!\1).)*)\1$/s.exec(text); return m ? m[2].replace(/\\(.)/gs, '$1') : undefined; };

/** Each name an author may write: the AuthoredContract key it sets, its parser, and what it takes (for messages). */
export const authoredNames = {
  'max-length': { key: 'maxLength', parse: integer(1, 1024), takes: 'an integer from 1 to 1024' },
  chars: { key: 'characters', parse: string, takes: 'a quoted string' },
  lines: { key: 'lines', parse: integer(1, 1024), takes: 'a positive integer' },
  // How the page places the component root (adapter-core analyses it so): on a root element only.
  host: { key: 'host', parse: host, takes: 'fill, fit, or fill <min>px <max>px' },
  // How many items the {#each} (map, v-for) directly inside the element renders: the adapter checks every count. It
  // bounds the template, which CSS does not see: written in the data-veriss attribute only (an @veriss rule is an error).
  items: { key: 'items', parse: range, takes: 'a count or a range <min>..<max> of counts from 0 to 1024', attributeOnly: true },
};

/** The items range of a data-veriss attribute's text (undefined without one; problems are the engine's to report). */
export const authoredItems = text => typeof text === 'string' ? readAttribute(text).values.items : undefined;

const legacy = [
  ['data-text-max-length', 'max-length', value => integer(1, 1024)(String(value).trim())],
  ['data-text-chars', 'chars', value => String(value)],
  ['data-text-one-line', 'lines', () => 1],
];

/** Read declarations ({prop, value}) into values by key, with a problem string for each that does not parse. */
export function readDeclarations(declarations) {
  const values = {}, problems = [];
  for (const { prop, value } of declarations) {
    const name = authoredNames[prop.toLowerCase()];
    if (!name) { problems.push(`${prop} is not a veriss constraint (known: ${Object.keys(authoredNames).join(', ')})`); continue; }
    const parsed = name.parse(String(value).trim());
    if (parsed === undefined) { problems.push(`${prop}: ${value} is not ${name.takes}`); continue; }
    if (Object.hasOwn(values, name.key) && !same(values[name.key], parsed)) problems.push(`${prop} is given twice with different values`);
    values[name.key] = parsed;
  }
  return { values, problems };
}

/** A data-veriss attribute's declaration list. */
export function readAttribute(text) {
  let root;
  try { root = postcss.parse(`x{${text}}`); } catch (error) { return { values: {}, problems: [`data-veriss="${text}" is not a declaration list (${error.reason ?? error.message})`] }; }
  const rule = root.nodes[0], stray = root.nodes.length !== 1 || rule?.type !== 'rule' || rule.nodes.some(n => n.type !== 'decl' && n.type !== 'comment');
  if (stray) return { values: {}, problems: [`data-veriss="${text}" is not a declaration list`] };
  return readDeclarations(rule.nodes.filter(n => n.type === 'decl'));
}

/**
 * An element's authored contract from its attributes and the @veriss rules that select it.
 * @param {Record<string, unknown> | undefined} attributes
 * @param {{ source: string, values: AuthoredContract, line?: number, file?: string }[]} rules the matching rules
 * @returns {{ contract: AuthoredContract, problems: { code: 'E_CONTRACT_SYNTAX' | 'E_CONTRACT_CONFLICT', message: string }[] }}
 */
export function authoredContract(attributes, rules = []) {
  const sources = [], problems = [];
  for (const [attribute, name, parse] of legacy) if (attributes && Object.hasOwn(attributes, attribute)) {
    const value = parse(attributes[attribute]);
    // An unparsed legacy length was ignored before (the text stayed assumed); it still is, so as not to change it.
    if (value !== undefined) sources.push({ where: attribute, values: { [authoredNames[name].key]: value } });
  }
  if (attributes && typeof attributes['data-veriss'] === 'string') {
    const read = readAttribute(attributes['data-veriss']);
    for (const p of read.problems) problems.push({ code: 'E_CONTRACT_SYNTAX', message: `data-veriss: ${p}` });
    sources.push({ where: 'data-veriss', values: read.values });
  }
  for (const rule of rules) sources.push({ where: `@veriss ${rule.source}${rule.line ? ` (${rule.file ?? ''}:${rule.line})` : ''}`, values: rule.values });
  const contract = {}, from = {};
  for (const { where, values } of sources) for (const [key, value] of Object.entries(values)) {
    if (Object.hasOwn(contract, key) && !same(contract[key], value)) { problems.push({ code: 'E_CONTRACT_CONFLICT', message: `${nameOf(key)} is ${JSON.stringify(contract[key])} in ${from[key]} but ${JSON.stringify(value)} in ${where}` }); continue; }
    contract[key] = value; from[key] ??= where;
  }
  return { contract, problems };
}

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nameOf = key => Object.entries(authoredNames).find(([, n]) => n.key === key)?.[0] ?? key;

/** The stylesheet without its @veriss rules (what a production build ships). */
export function stripVerissRules(css) {
  const root = postcss.parse(css);
  root.walkAtRules(rule => { if (rule.name.toLowerCase() === 'veriss') rule.remove(); });
  return root.toString();
}
