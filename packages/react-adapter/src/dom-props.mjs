// What React does with a prop on a DOM element (#26), as react-dom 19 does it in development: a name that is neither an
// HTML or SVG attribute nor React's own name for one leaks. React warns about a name with capitals ("does not
// recognize the prop") and writes it unless its value is a boolean; it writes a lowercase one silently; it warns about
// true or false on a name that is not a boolean attribute and leaves it out; and it warns about a known name written in
// the wrong case ("Did you mean"). The attribute tables are html-element-attributes and svg-element-attributes; React's
// names come from react-dom (src/react-dom-names.mjs, generated).
import { htmlElementAttributes } from 'html-element-attributes';
import { svgElementAttributes } from 'svg-element-attributes';
import { reactPropNames, falseTaken } from './react-dom-names.mjs';

const attributes = new Set([...Object.values(htmlElementAttributes).flat(), ...Object.values(svgElementAttributes).flat()]);
const reactByLower = new Map([...reactPropNames].map(name => [name.toLowerCase(), name]));
// React's own props that are never attributes (handled by React), and the ones the adapter models itself.
const own = new Set(['key', 'ref', 'children', 'dangerouslySetInnerHTML', 'suppressContentEditableWarning', 'suppressHydrationWarning', 'style', 'className', 'defaultValue', 'defaultChecked']);

/**
 * @param {string} tag the element
 * @param {string} name the prop as written
 * @param {string|number|boolean|undefined} value a literal value, or undefined when it is not known statically
 * @returns {null | {kind: 'unrecognized'|'written'|'boolean'|'case', react?: string}}
 */
export function propLeak(tag, name, value) {
  // a custom element takes any prop as an attribute or property
  if (tag.includes('-') || own.has(name) || /^on[A-Z]/.test(name) || /^(?:aria|data)-/.test(name)) return null;
  const react = reactByLower.get(name.toLowerCase());
  // a known name in the wrong case (class, tabindex, stroke-width): React warns and suggests its own
  if (react && react !== name) return { kind: 'case', react };
  const known = reactPropNames.has(name) || attributes.has(name);
  // true or false: taken on a boolean (or booleanish) React name; on a name with capitals React does not know, the
  // "does not recognize" warning; on any other, "Received `true`/`false` for a non-boolean attribute"
  if (typeof value === 'boolean') return known && falseTaken.has(name) ? null : !known && /[A-Z]/.test(name) ? { kind: 'unrecognized' } : { kind: 'boolean' };
  if (known) return null;
  return { kind: /[A-Z]/.test(name) ? 'unrecognized' : 'written' };
}
