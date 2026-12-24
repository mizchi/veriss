// What an author states about an element, in one grammar: a CSS declaration list, written in the data-veriss
// attribute (or, for the names that are not attribute-only, in an @veriss rule; ./authored.ts).
//
//   <h3 data-veriss="max-length: 40; chars: '0123456789'; lines: 1">…</h3>
//   <section data-veriss="noshift: results; noshift-on: loading">…</section>
//
// This module imports nothing: the browser runtime (./runtime.ts) reads the attribute too, and a page should not
// load postcss for it. The attribute is split here rather than by postcss for the same reason.

/** @typedef {{ mode: 'fill' | 'fit', min?: number, max?: number }} AuthoredHost */

const integer = (min: number, max: number) => (text: string) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max ? Number(text) : undefined;
// host: fill | fit | fill <min>px <max>px (min ≤ max).
const host = (text: string) => {
  const m = /^(fill|fit)(?:\s+(\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px)?$/i.exec(text.trim());
  if (!m || (m[2] !== undefined && (m[1].toLowerCase() === 'fit' || Number(m[2]) > Number(m[3])))) return undefined;
  return { mode: m[1].toLowerCase(), ...(m[2] !== undefined ? { min: Number(m[2]), max: Number(m[3]) } : {}) };
};
// items: <n> or <min>..<max> (0 ≤ min ≤ max ≤ 1024).
const range = (text: string) => { const m = /^(\d+)(?:\s*\.\.\s*(\d+))?$/.exec(text.trim()); if (!m) return undefined; const min = Number(m[1]), max = Number(m[2] ?? m[1]); return min <= max && max <= 1024 ? { min, max } : undefined; };
const string = (text: string) => { const m = /^(["'])((?:\\.|(?!\1).)*)\1$/s.exec(text); return m ? m[2].replace(/\\(.)/gs, '$1') : undefined; };
const name = (text: string) => /^-?[A-Za-z_][\w-]*$/.test(text) ? text : undefined;
const names = (text: string) => { const list = text.split(/\s+/).filter(Boolean); return list.length && list.every(t => /^[^\s"'\\]+$/.test(t)) ? list : undefined; };
const keyword = (...words: any[]) => (text: string) => words.includes(text.toLowerCase()) ? text.toLowerCase() : undefined;
// A quoted string, or the text as written; empty is not a value.
const text = (value: string) => { const s = string(value) ?? (/^["']/.test(value) ? undefined : value); return s?.trim() ? s.trim() : undefined; };

/**
 * Each name an author may write: the key it sets, its parser, and what it takes (for messages). attributeOnly: the
 * name is read from the element's attribute alone (by an adapter or a module that does not see the stylesheet), so an
 * @veriss rule giving it is an error. text: it states something about the element's text (the layout's contract).
 */
export const authoredNames: Record<string, any> = {
  'max-length': { key: 'maxLength', parse: integer(1, 1024), takes: 'an integer from 1 to 1024', text: true },
  chars: { key: 'characters', parse: string, takes: 'a quoted string', text: true },
  lines: { key: 'lines', parse: integer(1, 1024), takes: 'a positive integer', text: true },
  // How the page places the component root (adapter-core analyses it so): on a root element only.
  host: { key: 'host', parse: host, takes: 'fill, fit, or fill <min>px <max>px', text: true },
  // How many items the {#each} (map, v-for) directly inside the element renders: the adapter checks every count. It
  // bounds the template, which CSS does not see.
  items: { key: 'items', parse: range, takes: 'a count or a range <min>..<max> of counts from 0 to 1024', attributeOnly: true, text: true },
  // The element keeps its box between the component's states (adapter-core's noshift.mjs, and the runtime's
  // attribution), compared only between states that differ in the conditions noshift-on names.
  noshift: { key: 'noshift', parse: name, takes: 'a name', attributeOnly: true },
  'noshift-on': { key: 'noshiftOn', parse: names, takes: 'one or more condition names', attributeOnly: true },
  // veriss/skeleton: the outlet a route renders into, and the boxes painted as placeholders inside it.
  skeleton: { key: 'skeleton', parse: keyword('outlet', 'placeholder'), takes: 'outlet or placeholder', attributeOnly: true },
  // veriss/critical: the element's text may be any length (laid out empty, the least it can take).
  text: { key: 'text', parse: keyword('free'), takes: 'free', attributeOnly: true },
  // WCAG 2.5.8's exceptions for a small target: an equivalent control (its id), or an essential presentation (why).
  'a11y-equivalent': { key: 'a11yEquivalent', parse: text, takes: 'the id of the equivalent control', attributeOnly: true },
  'a11y-essential': { key: 'a11yEssential', parse: text, takes: 'the reason the presentation is essential', attributeOnly: true },
};

// A value as a quoted string the grammar reads back (string() above): a backslash and the quote are escaped.
const quoted = (v: string) => `'${String(v).replace(/[\\']/g, c => `\\${c}`)}'`;

/** The attributes veriss read before data-veriss, and the declaration to write in their place (from the old value). */
export const retiredAttributes: Record<string, (value: string) => string> = {
  'data-text-max-length': (v: string) => `max-length: ${v.trim() || '<n>'}`,
  // chars: every character counts, a space too, so the value is kept as written.
  'data-text-chars': (v) => `chars: ${quoted(v)}`,
  'data-text-one-line': () => 'lines: 1',
  'data-text-free': () => 'text: free',
  'data-noshift': (v: string) => `noshift: ${name(v.trim()) ?? '<name>'}`,
  'data-noshift-on': (v: string) => `noshift-on: ${v.trim() || '<conditions>'}`,
  'data-skeleton': () => 'skeleton: placeholder',
  'data-skeleton-outlet': () => 'skeleton: outlet',
  'data-a11y-equivalent': (v: string) => `a11y-equivalent: ${/^[\w-]+$/.test(v.trim()) ? v.trim() : v.trim() ? quoted(v.trim()) : '<id>'}`,
  'data-a11y-essential': (v: string) => `a11y-essential: ${v.trim() ? quoted(v.trim()) : '<reason>'}`,
};

const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);

/** Read declarations ({prop, value}) into values by key, with a problem string for each that does not parse. */
export function readDeclarations(declarations: (import('postcss').Declaration | { prop: string; value: string })[]): any {
  const values: Record<string, unknown> = {}, problems = [];
  for (const { prop, value } of declarations) {
    const key = prop.toLowerCase(), known = Object.hasOwn(authoredNames, key) ? authoredNames[key] : undefined;
    if (!known) { problems.push(`${prop} is not a veriss constraint (known: ${Object.keys(authoredNames).join(', ')})`); continue; }
    const parsed = known.parse(String(value).trim());
    if (parsed === undefined) { problems.push(`${prop}: ${value} is not ${known.takes}`); continue; }
    if (Object.hasOwn(values, known.key) && !same(values[known.key], parsed)) problems.push(`${prop} is given twice with different values`);
    values[known.key] = parsed;
  }
  return { values, problems };
}

// Split a declaration list at the semicolons outside strings and comments. A brace, an unclosed string or comment,
// or a part without a colon is not a declaration list (postcss read it so before; the problem is reported, never dropped).
function declarations(text: string) {
  const parts = []; let part = '', quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { part += c; if (c === '\\' && i + 1 < text.length) part += text[++i]; else if (c === quote) quote = null; continue; }
    if (c === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); if (end < 0) return null; i = end + 1; part += ' '; continue; }
    if (c === '"' || c === "'") quote = c;
    if (c === '{' || c === '}') return null;
    if (c === ';') { parts.push(part); part = ''; continue; }
    part += c;
  }
  if (quote) return null;
  parts.push(part);
  const out = [];
  for (const p of parts.map(p => p.trim()).filter(Boolean)) {
    const colon = p.indexOf(':');
    if (colon < 0) return null;
    const prop = p.slice(0, colon).trim(), value = p.slice(colon + 1).trim();
    if (!/^-?[A-Za-z_][\w-]*$/.test(prop) || !value) return null;
    out.push({ prop, value });
  }
  return out;
}

/** A data-veriss attribute's declaration list: values by key, and a problem string for each part that does not parse. */
export function readVerissAttribute(text: string): { values: Record<string, unknown>; problems: string[] } {
  const list = declarations(String(text));
  if (!list) return { values: {}, problems: [`data-veriss="${text}" is not a declaration list`] };
  return readDeclarations(list);
}

/** One key of an element's data-veriss (undefined when the attribute is absent, dynamic, or does not give it). */
export const verissValue = (text: string | undefined, key: string): unknown => { if (typeof text !== 'string') return undefined; const { values } = readVerissAttribute(text); return Object.hasOwn(values, key) ? values[key] : undefined; };
