// The shared part of the component adapters (Svelte, Vue, React with StyleX or Linaria). An adapter turns one
// component into its template states — { html, choices } with the conditions each takes — plus its CSS; this module
// analyses every state with the generic core and reports what holds per state. The core knows nothing of components.
import { htmlRestructurings, phrasingTags } from 'veriss/html';
import { analyzeHTMLIn } from './analysis-memo.mjs';
import { linesBoundContract } from './lines-bound.mjs';
import { parseFragment, serialize } from 'parse5';
import { noShift } from './noshift.mjs';
export { authoredItems } from 'veriss';
import { verissValue, retiredAttributes, retiredMessage } from 'veriss';
import { reachingRules } from './reach.mjs';
import { cssRules } from 'veriss/component-summary';
import { viewportDependent, heightDependent, childPlaceholder, childPlacement, blockProfile, contentWidths, checkChildren, withBlockAxisUnknown, slotPlaceholder, checkSlots, inferSummary } from 'veriss/component-summary';
import { lineAt } from './source-line.mjs';
/** Whether a data-veriss attribute's text (a static one; undefined for none or a dynamic one) declares noshift. */
export const declaresNoshift = text => verissValue(text, 'noshift') !== undefined;
/** Of an element's attribute names, those veriss no longer reads (a child tag's: the boundary carries them, see boundary). */
export const retiredOn = names => names.filter(n => typeof n === 'string' && Object.hasOwn(retiredAttributes, n.toLowerCase())).map(n => n.toLowerCase());

// items: <min>..<max> on the element around a list (an {#each}, v-for, .map()): the counts the adapter renders, every
// one in the range, in place of eachCounts. listItems gives the counts and the assumption to record; itemsMisplaced
// the error for an element whose content is not one list.
export const listItems = (items, eachCounts, list) => items
  ? { counts: Array.from({ length: items.max - items.min + 1 }, (_, i) => items.min + i), assumption: `${list} is checked at every count from ${items.min} to ${items.max} (items), all items taking the same branch choices` }
  : { counts: eachCounts, assumption: `${list} is checked at ${eachCounts.join(', ')} items, all items taking the same branch choices` };
export const itemsMisplaced = (tag, items, list, line) => ({ code: 'E_CONTRACT_SYNTAX', ...(line ? { line } : {}),
  message: `<${tag}> has items: ${items.min}..${items.max}, but its content is not one ${list}: items bounds the ${list} directly inside the element it is written on` });

/** Choices of two variants merge unless they take one condition both ways (that combination cannot happen). */
export const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) { if (k in out && out[k] !== v) return null; out[k] = v; } return out; };
export const choose = (key, value) => ({ [key]: value });

/**
 * Every combination of the variant lists (concatenating their html), dropping contradictory ones; more than
 * `maxStates` combinations call `onLimit` and keep the first ones (the adapter reports that as Unknown).
 */
export function product(lists, { maxStates = 64, onLimit = () => {} } = {}) {
  let acc = [{ html: '', choices: {} }];
  for (const list of lists) {
    const next = [];
    for (const left of acc) for (const right of list) { const choices = merge(left.choices, right.choices); if (choices) next.push({ html: left.html + right.html, choices }); }
    acc = next;
    if (acc.length > maxStates) { onLimit(maxStates); return acc.slice(0, maxStates); }
  }
  return acc;
}

/** The condition key of an expression's source text: a leading ! is a negation of the same condition. */
// The selectors of a stylesheet (rule preludes, also inside @media/@supports/@layer), comments and strings skipped.
export function selectorsOf(css) {
  const out = [], text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let start = 0, depth = 0, quote = null, inDecl = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') { const prelude = text.slice(start, i).trim(); inDecl[depth] = !prelude.startsWith('@'); if (prelude && !prelude.startsWith('@')) out.push(prelude.split(';').pop().trim()); depth++; start = i + 1; }
    else if (c === '}') { depth = Math.max(0, depth - 1); start = i + 1; }
    else if (c === ';') start = i + 1;
  }
  return out.filter(Boolean);
}
// Scope escapes in a component stylesheet: the pseudo-classes (global, deep, slotted) that reach past its own elements.
export const scopeEscapes = (css, kinds) => selectorsOf(css).flatMap(selector => {
  const found = kinds.filter(kind => new RegExp(`:${kind}(?:\\(|\\s|$)`).test(selector));
  return found.length ? [{ selector, kind: found.map(k => `:${k}`).join(', ') }] : [];
});
// A boundary marker in a state's markup: content another component (or the caller) renders here.
// rootClasses: classes the caller writes on a child component's tag that land on the child's root element (Vue's
// attribute fallthrough). A selector of the caller's whose subject is one of them may style that root (selector usage).
// Each class is percent-encoded past [\w-] (veriss's HTML reader decodes it), so `md:flex` stays `md:flex`.
const encodeClass = c => String(c).replace(/[^\w-]/gu, ch => [...new TextEncoder().encode(ch)].map(b => `%${b.toString(16).toUpperCase().padStart(2, '0')}`).join(''));
// retired: attributes veriss no longer reads, written on the tag the boundary replaces (reported as E_CONTRACT_SYNTAX:
// the markup that reaches veriss no longer has the tag).
// line: the source line of the tag, where a finding about the child (its summary checked here, ADR-0031) is reported.
// unsummarized: this use of the child is not one its summary holds for (the adapter keeps it Unknown), though another
// use of the same child may be.
export const boundary = (kind, name, contract, rootClasses = [], retired = [], line, { unsummarized = false } = {}) => `<!--isle-boundary:${kind}${name ? ` ${String(name).replace(/[^\w.$-]/g, '')}` : ''}${contract ? ` contract=${contract}` : ''}${rootClasses.length ? ` root-class=${rootClasses.filter(c => String(c)).map(encodeClass).join('.')}` : ''}${unsummarized ? ' unsummarized' : ''}${retired.length ? ` retired=${retired.join(',')}` : ''}${Number.isInteger(line) ? ` line=${line}` : ''}-->`;

// Props typed as a union of string or number literals ('Active' | 'Pending review'; Babel and ESTree literal nodes):
// name → values, from a props type's members (a type literal, or a local alias / interface). Optional props are left
// out (an absent prop renders nothing). `declared(name)` says whether the component reads the prop by that name. A member
// typed by a local alias (type Filter = 'all' | 'read') is resolved in `body`, the script's statements.
const literalValue = t => t?.type === 'TSLiteralType' && (['StringLiteral', 'NumericLiteral'].includes(t.literal.type) || (t.literal.type === 'Literal' && ['string', 'number'].includes(typeof t.literal.value))) ? [t.literal.value] : null;
export function literalUnionProps(members, declared = () => true, body = []) {
  const out = new Map();
  const alias = t => {
    if (t?.type !== 'TSTypeReference' || t.typeName?.type !== 'Identifier' || t.typeParameters) return t;
    for (const stmt of body ?? []) {
      const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
      if (decl?.type === 'TSTypeAliasDeclaration' && decl.id.name === t.typeName.name && !decl.typeParameters) return decl.typeAnnotation;
    }
    return t;
  };
  for (const m of members ?? []) {
    if (m.type !== 'TSPropertySignature' || m.key?.type !== 'Identifier' || m.optional || !declared(m.key.name)) continue;
    const type = alias(m.typeAnnotation?.typeAnnotation);
    const values = literalValue(type) ?? (type?.type === 'TSUnionType' && type.types.every(literalValue) ? type.types.flatMap(literalValue) : null);
    if (values) out.set(m.key.name, values);
  }
  return out;
}
// Type members of a props annotation: an inline type literal or a reference to an alias / interface in `body`.
export function propsMembers(annotation, body) {
  if (annotation?.type === 'TSTypeLiteral') return annotation.members;
  if (annotation?.type !== 'TSTypeReference' || annotation.typeName.type !== 'Identifier') return null;
  for (const stmt of body ?? []) {
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (decl?.type === 'TSTypeAliasDeclaration' && decl.id.name === annotation.typeName.name && decl.typeAnnotation.type === 'TSTypeLiteral') return decl.typeAnnotation.members;
    if (decl?.type === 'TSInterfaceDeclaration' && decl.id.name === annotation.typeName.name) return decl.body.body;
  }
  return null;
}
// A state's comparisons of literal props (status === 'Active', props.status !== 'x') agree with their chosen values. A prop
// that is compared but not chosen itself (never rendered as text) must still have one value all its comparisons agree
// with: filter === 'all' and filter === 'unread' both true is no state of the component.
const literalComparison = key => /^(?:props\.)?(\w+)\s*(===?|!==?)\s*(['"])(.*)\3$/.exec(key);
export const literalChoicesAgree = (choices, literalProps) => {
  const holds = (value, m, held) => ((String(value) === m[4]) === m[2].startsWith('=')) === held;
  const open = new Map();
  for (const [key, held] of Object.entries(choices)) {
    const m = literalComparison(key);
    if (!m || !literalProps.has(m[1])) continue;
    if (m[1] in choices) { if (!holds(choices[m[1]], m, held)) return false; }
    else open.set(m[1], [...(open.get(m[1]) ?? []), [m, held]]);
  }
  return [...open].every(([name, tests]) => literalProps.get(name).some(value => tests.every(([m, held]) => holds(value, m, held))));
};

export function conditionKey(text) {
  let key = String(text).trim(), negate = false;
  while (key.startsWith('!') && !key.startsWith('!=')) { negate = !negate; key = key.slice(1).trim(); }
  while (/^\(.*\)$/.test(key)) key = key.slice(1, -1).trim();
  return { key, negate };
}

// The state is the body's content: text at its root is the body's own, and its marker (rootClass) goes on the body.
// A page wrapper that ignores rootClass leaves that text without a contract, so Unknown.
const page = (html, { rootClass } = {}) => `<html lang="en"><body${rootClass ? ` class="${rootClass}"` : ''}>${html}</body></html>`;

// Text without a size contract makes the layout Unknown. assumeText gives every element with direct text a contract
// of one line (lineHeight px, default 24) and no minimum width — an assumption the lint output states: text overflow
// is then not checked, and heights hold only for one-line text. Elements are marked with a class no CSS matches.
// Text beside child elements (a button, a div, an icon span): in a flex or grid container each run of it is
// an anonymous item, which lays out like an unstyled span there (blockified, the parent's inherited text styles,
// flex: 0 1 auto, min-width: auto). Each run is wrapped in a marked span so it is measured as a text box; elsewhere
// (block flow) the result is Unknown either way. Skipped when a selector could match the added span (*, span, a
// structural pseudo-class, a sibling combinator): then the wrapper would change what the CSS selects.
// A universal rule that only zeroes margin or padding, or sets box-sizing, gives the span what an anonymous box has
// (its initial values; box-sizing does not size an auto box): the usual reset (*{box-sizing:border-box;margin:0})
// does not stop the wrapping.
const neutralUniversal = /(?<=^|\})\s*(?:\*|\*?::?(?:before|after))(?:\s*,\s*(?:\*|\*?::?(?:before|after)))*\s*\{(\s*(?:(?:margin|padding)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?\s*:\s*0(?:px)?|box-sizing\s*:\s*(?:border-box|content-box))\s*;?)*\s*\}/g;
const wrapsSafely = css => !selectorsOf(css.replace(neutralUniversal, '')).some(sel => /(?:^|[\s,>(])\*|(?:^|[\s,>(])span\b|:(?:first|last|nth|only)-|:empty|:has\(|[+~]/.test(sel));
function wrapTextRuns(html) {
  const fragment = parseFragment(html);
  let n = 0;
  const walk = node => {
    const kids = node.childNodes ?? [];
    const texts = kids.filter(c => c.nodeName === '#text' && c.value.trim()), elements = kids.filter(c => c.tagName);
    // Also beside a phrasing child without text (an icon span: in a flex or grid container it is an item, and the text
    // beside it an anonymous one). Runs whose phrasing children all have text (Posted <strong>today</strong>) stay one
    // text leaf, as before.
    const textOf = c => (c.childNodes ?? []).some(k => (k.nodeName === '#text' && k.value.trim()) || (k.tagName && textOf(k)));
    if ((node === fragment || node.tagName) && texts.length && elements.some(c => !phrasingTags.has(c.tagName) || !textOf(c))) {
      node.childNodes = kids.map(c => {
        if (!(c.nodeName === '#text' && c.value.trim())) return c;
        const span = parseFragment(`<span class="__anon${n++}"></span>`).childNodes[0];
        span.childNodes = [{ ...c, value: c.value.trim(), parentNode: span }]; span.parentNode = node;
        return span;
      }).filter(c => !(c.nodeName === '#text' && !c.value.trim()));
    }
    for (const child of node.childNodes ?? []) if (child.tagName !== 'svg' && !isSlot(child)) walk(child);
  };
  walk(fragment);
  return { html: serialize(fragment), count: n };
}

// The text markers (class __textN, __phN) are the adapter's, not the component's: an element whose label would be its
// marker alone (no class or id of its own) is named as the engine names an element without a class, tag@path, in the
// state's findings (the path as the engine counts it: the page's html, its body, then the component's elements).
const markerLabel = /(^|[^\w-])\.(__(?:text|ph)\d+)(?![\w-])/g;
function namedMarkers(report, html, name, rootClass) {
  if (!/__(?:text|ph)\d/.test(html) && !rootClass) return report;
  const names = new Map(rootClass ? [[rootClass, `body@${name}/0`]] : []);
  const walk = (node, path) => (node.childNodes ?? []).filter(c => c.tagName).forEach((el, i) => {
    const at = `${path}/${i}`, attrs = Object.fromEntries(el.attrs.map(a => [a.name, a.value]));
    const classes = String(attrs.class ?? '').split(/\s+/).filter(Boolean);
    if (!attrs.id && classes.length && classes.every(c => /^__(?:text|ph)\d+$/.test(c))) for (const c of classes) names.set(c, `${el.tagName}@${at}`);
    walk(el.tagName === 'template' ? el.content : el, at);
  });
  walk(parseFragment(html), `${name}/0`);
  if (!names.size) return report;
  const rename = text => typeof text === 'string' ? text.replace(markerLabel, (m, before, marker) => names.has(marker) ? `${before}${names.get(marker)}` : m) : text;
  const renamed = list => list?.map(d => ({ ...d, ...(d.box !== undefined ? { box: rename(d.box) } : {}), ...(d.message !== undefined ? { message: rename(d.message) } : {}) }));
  return { ...report, diagnostics: renamed(report.diagnostics) ?? report.diagnostics, ...(report.layoutWarnings ? { layoutWarnings: renamed(report.layoutWarnings) } : {}),
    ...(report.accessibility ? { accessibility: { ...report.accessibility, ...(report.accessibility.warnings ? { warnings: renamed(report.accessibility.warnings) } : {}) } } : {}),
    ...(report.integrity ? { integrity: { ...report.integrity, ...(report.integrity.warnings ? { warnings: renamed(report.integrity.warnings) } : {}) } } : {}),
    ...(report.selectors ? { selectors: { ...report.selectors, warnings: renamed(report.selectors.warnings) ?? [] } } : {}) };
}

// A marker's text as written, white space and all (the analysis' facts have it collapsed).
const rawText = node => (node.childNodes ?? []).map(c => c.nodeName === '#text' ? c.value : c.tagName && c.tagName !== 'svg' ? rawText(c.tagName === 'template' ? c.content : c) : '').join('');
// White space that the computed white-space keeps (line breaks, runs of spaces, tabs) and the measurement would collapse.
function keptWhiteSpace(text, whiteSpace) {
  if (whiteSpace === 'pre-line') return /[\n\r\f]/.test(text.trim());
  if (['pre', 'pre-wrap', 'break-spaces'].includes(whiteSpace)) return text !== text.trim().replace(/[ \t\n\r\f]+/g, ' ');
  return false;
}

// The box standing for {children} (slotPlaceholder): its text is not the component's, so it is not a text box.
const isSlot = node => node.attrs?.some(a => a.name === 'class' && /(?:^|\s)__slot\d+(?:\s|$)/.test(a.value));
function markText(html, start = 0) {
  const fragment = parseFragment(html);
  let n = start;
  // Phrasing elements (a, span, strong, …) inside an element with text of its own are its inline content (the box tree
  // folds them into it): only that element is a text box.
  const phrasing = node => phrasingTags.has(node.tagName) && (node.childNodes ?? []).filter(c => c.tagName).every(phrasing);
  const walk = node => {
    // An inline svg is one replaced box: its <title>/<text> are not CSS text boxes.
    if (node.tagName === 'svg' || isSlot(node)) return;
    const ownText = (node.childNodes ?? []).some(c => c.nodeName === '#text' && c.value.trim());
    const folds = (node === fragment || node.tagName) && ownText && (node.childNodes ?? []).filter(c => c.tagName).every(phrasing);
    if (!folds) for (const child of node.childNodes ?? []) walk(child);
    // An element without text of its own whose children are two or more phrasing elements with text is, in block
    // flow, one text leaf of them (the engine folds it): it gets the text box too (harmless where it is not folded).
    const elements = (node.childNodes ?? []).filter(c => c.tagName), hasText = c => (c.childNodes ?? []).some(k => (k.nodeName === '#text' && k.value.trim()) || (k.tagName && hasText(k)));
    const inlineRun = (node === fragment || node.tagName) && !ownText && elements.length >= 2 && elements.every(c => phrasing(c) && c.tagName !== 'img') && elements.some(hasText);
    if (node === fragment && (ownText || inlineRun)) { root = `__text${n++}`; texts[root] = rawText(node); }
    else if (node.tagName && (ownText || inlineRun)) {
      const id = `__text${n++}`, cls = node.attrs.find(a => a.name === 'class');
      texts[id] = rawText(node);
      if (cls) cls.value = `${cls.value} ${id}`.trim(); else node.attrs.push({ name: 'class', value: id });
    }
    // A text field with a placeholder: marked so its measured placeholder width can be given to it.
    if (node.tagName === 'input' && node.attrs.some(a => a.name === 'placeholder' && a.value.trim() && !a.value.includes('…') && a.value !== 'dynamic')) {
      const id = `__ph${placeholders++}`, cls = node.attrs.find(a => a.name === 'class');
      if (cls) cls.value = `${cls.value} ${id}`.trim(); else node.attrs.push({ name: 'class', value: id });
    }
  };
  let placeholders = 0, root = null;
  const texts = {};
  walk(fragment);
  return { html: serialize(fragment), count: n - start, root, texts };
}

/**
 * Analyse the states of one component.
 * @param {{states: {html: string, choices: object}[], css: string, unknowns?: {code, message}[], assumptions?: string[]}} component
 * @param {object} options veriss options plus pageCSS (CSS of the page around the component) and page(html, {rootClass}):
 *   the document around a state; rootClass, when given, is the text marker of text at the state's root, for the body.
 */
const printableASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
// A text leaf's computed font (reportTextFonts) as a text contract measured with the given font files, or null when
// the font is not one of them or is not measurable (a non-px size, line-height: normal, letter-spacing).
function measuredContract(facts, textMetrics, fonts, defaultFontSize) {
  // Dynamic text ({expression}, {{ … }}) is rendered as the placeholder '…': its real string is not known, so it is
  // never measured (a literal '…' in the template stays assumed too).
  // A maximum length (max-length in data-veriss, with chars or printable ASCII) measures every string of that
  // many characters instead: dynamic text can be checked that way.
  const domain = facts && !facts.varied && /^\d+$/.test(String(facts.maxLength ?? '')) ? { characters: facts.characters ?? printableASCII, maxLength: Number(facts.maxLength) } : null;
  if (!facts || facts.varied || (!domain && (!facts.text || facts.text.includes('…')))) return null;
  const family = Object.keys(fonts).find(name => name.toLowerCase() === String(facts.family).replace(/["']/g, '').split(',')[0].trim().toLowerCase());
  const px = v => /^\d+(?:\.\d+)?px$/.test(String(v)) ? Number(String(v).slice(0, -2)) : undefined;
  // font-size: medium (the user's default, from html or font: inherit) is the default font size the analysis assumes.
  const size = px(facts.size) ?? (facts.size === 'medium' && defaultFontSize ? defaultFontSize : undefined);
  const lineHeight = px(facts.lineHeight) ?? (/^\d+(?:\.\d+)?$/.test(String(facts.lineHeight)) && size ? Number(facts.lineHeight) * size : undefined);
  const weight = facts.weight === 'normal' ? 400 : facts.weight === 'bold' ? 700 : /^\d+$/.test(String(facts.weight)) ? Number(facts.weight) : undefined;
  if (!family || !size || !lineHeight || !weight || facts.style !== 'normal' || facts.letterSpacing !== 'normal') return null;
  // lines: 1: expected to fit on one line whatever white-space allows. A length domain has no fixed line
  // breaks, so it needs one line (nowrap CSS or the attribute).
  // lines: N (above 1) on dynamic text with a length bound that wraps anywhere, greedily: a bound on its lines
  // (lines-bound.mjs). Any other text with lines: N is left to the engine's Unknown.
  if (domain && facts.lines > 1 && !facts.oneLine) {
    if (facts.whiteSpace !== 'normal' || facts.overflowWrap !== 'anywhere' || facts.wordBreak !== 'normal' || !['auto', 'stable'].includes(facts.textWrapStyle) || facts.hyphens === 'auto') return null;
    try { return linesBoundContract({ font: { family, size, lineHeight, weight }, ...domain, lines: facts.lines, ...(facts.lang ? { lang: facts.lang } : {}) }, textMetrics); } catch (error) { return { unmeasurable: error.message }; }
  }
  const nowrap = ['nowrap', 'pre'].includes(facts.whiteSpace);
  const wrap = nowrap ? 'nowrap' : facts.oneLine ? 'one-line' : domain ? null : ['normal', 'pre-line', 'pre-wrap'].includes(facts.whiteSpace) ? (facts.overflowWrap === 'anywhere' ? 'anywhere' : 'normal') : null;
  if (!wrap) return null;
  const contract = { text: { font: { family, size, lineHeight, weight }, ...(domain ?? { content: facts.text }), ...(facts.lang ? { lang: facts.lang } : {}), ...(wrap === 'normal' && facts.overflowWrap !== 'normal' ? { overflowWrap: facts.overflowWrap } : {}), ...(['normal', 'anywhere'].includes(wrap) && facts.wordBreak === 'break-all' ? { wordBreak: 'break-all' } : {}) }, wrap };
  // A text the font file cannot measure (a character it lacks, a feature not modeled): not a size, but a reason the
  // caller reports as Unknown (its text is then only assumed to fit).
  try { return textMetrics.resolveBoxes({ x: contract }).x; } catch (error) { return { unmeasurable: error.message }; }
}

// Overflow-like findings that text resizing can cause (SC 1.4.4 compares them at 1× and 2× the default font size).
const resizeCodes = new Set(['E_LAYOUT_CONTENT', 'E_LAYOUT_ITEM_SIZE', 'E_LAYOUT_TRACKS', 'E_LAYOUT_PAGE_OVERFLOW', 'E_LAYOUT_PROTRUSION', 'E_A11Y_TEXT_OBSCURED', 'E_A11Y_TEXT_START_OBSCURED', 'W_LAYOUT_CLIPPED', 'W_LAYOUT_TRUNCATED']);

// uas: ['chromium', 'firefox', 'webkit'] analyses the component with each browser's form-control UA profile (the ua
// layout option) and merges the results: a finding lists the browsers it holds in (browsers), so what breaks in one
// browser only is told apart from what breaks everywhere.
export function analyzeStates(component, allOptions = {}) {
  const { uas, ...rest } = allOptions;
  if (rest.host !== undefined && !(rest.host && Number.isFinite(rest.host.min) && Number.isFinite(rest.host.max) && rest.host.min >= 0 && rest.host.min <= rest.host.max))
    throw new TypeError('Invalid host option: { min, max } in px, 0 <= min <= max');
  // (A host with no viewport: the first analysis, which reads the roots' hosts, needs a viewport; the host's range is one.)
  if (rest.host && !rest.viewport) rest.viewport = { min: rest.host.min, max: rest.host.max };
  if (!Array.isArray(uas) || !uas.length) return analyzeOneProfile(component, rest);
  const results = uas.map(ua => ({ ua, result: analyzeOneProfile(component, { ...rest, ua }) }));
  const base = results[0].result;
  const keyOf = f => `${f.code}\u0000${f.path ?? f.box}`;
  const merged = new Map();
  for (const { ua, result } of results) for (const f of result.findings) {
    if (!merged.has(keyOf(f))) merged.set(keyOf(f), { ...f, states: [...f.states], browsers: [] });
    const m = merged.get(keyOf(f));
    if (!m.browsers.includes(ua)) m.browsers.push(ua);
  }
  const unknowns = [];
  for (const { ua, result } of results) for (const u of result.unknowns) if (!unknowns.some(x => x.message === u.message)) unknowns.push(uas.length > 1 && !results.every(r => r.result.unknowns.some(x => x.message === u.message)) ? { ...u, message: `${u.message} (with the ${ua} UA profile)` } : u);
  const order = { violated: 2, unknown: 1, verified: 0 };
  const status = results.map(r => r.result.status).reduce((a, b) => order[b] > order[a] ? b : a, 'verified');
  return { ...base, status, unknowns, findings: [...merged.values()], browsers: uas,
    coverage: { ...base.coverage, assumptions: [...base.coverage.assumptions, `form controls checked with the UA profiles of ${uas.join(', ')}`] } };
}

// host (an authored constraint on the component root, veriss/src/authored.mjs): how the page places the component.
// fill puts it in a block body (it fills the allocated width), fit in a flex row (content-sized); fill <min> <max>
// makes that range the allocated width in place of the viewport's. The roots' hosts come from a first analysis; a
// component that declares one is analysed again so placed. The host option ({ min, max }) is a fill <min> <max> on every
// root, written by the caller instead of the source (ADR-0031: a summary is inferred over the widths a parent may give). A range is a slot, not the viewport: where the CSS depends
// on the viewport (@media, viewport units, position: fixed) the two differ, which is not modeled (Unknown).
const placementCSS = { fill: 'body{display:block}', fit: 'body{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:flex-start;justify-content:flex-start}' };
function placed(component, first, options) {
  // (A state that renders no element, as {#if open} closed, has no root to place: it does not count.)
  const reported = first.states.filter(s => Array.isArray(s.report?.hosts) && /<[a-z]/i.test(s.html ?? '<x'));
  const values = new Map(), given = options.host ? { mode: 'fill', min: options.host.min, max: options.host.max } : null;
  for (const s of reported) for (const h of [...(s.report.hosts.length ? s.report.hosts.map(h => h.host) : [given]), ...(given ? [given] : [])]) {
    const key = JSON.stringify(h);
    if (!values.has(key)) values.set(key, { host: h, states: [] });
    if (!values.get(key).states.includes(s.choices)) values.get(key).states.push(s.choices);
  }
  if (values.size > 1) return { conflict: { code: 'E_CONTRACT_CONFLICT', severity: 'error', box: 'host', rule: 'authored-contract', states: [...values.values()].flatMap(v => v.states),
    message: `the component roots give different hosts across states (${[...values.values()].map(v => v.host ? `${v.host.mode}${v.host.min !== undefined ? ` ${v.host.min}px ${v.host.max}px` : ''}` : 'none').join(', ')}): the page places a component one way, so write the same host on every root` } };
  const host = [...values.values()][0]?.host;
  if (!host) return {};
  if (host.min !== undefined && viewportDependent(`${options.pageCSS ?? ''}\n${component.css}`)) return { unknown: { code: 'U_LAYOUT_HOST', message: `host: fill ${host.min}px ${host.max}px allocates a width apart from the viewport's, and the CSS depends on the viewport (@media, viewport units or position: fixed), which is not modeled with a slot` } };
  const viewport = host.min !== undefined ? { ...options.viewport, min: host.min, max: host.max } : options.viewport;
  return { options: { ...options, viewport, pageCSS: `${options.pageCSS ?? ''}\n${placementCSS[host.mode]}` }, host };
}

// Errors an adapter finds in the template itself (an authored constraint it cannot read, E_CONTRACT_SYNTAX): findings
// of every state, so the result is violated whatever the analysis says.
function analyzeOneProfile(component, allOptions = {}) {
  const result = analyzeOneProfileOnce(component, allOptions), errors = component.templateErrors ?? [];
  if (!errors.length) return result;
  const states = result.states.map(s => s.choices);
  return { ...result, status: 'violated', findings: [...result.findings, ...errors.map(e => ({ code: e.code, severity: 'error', box: 'template', rule: 'authored-contract', message: e.message, states, ...(e.line ? { line: e.line } : {}) }))] };
}

function analyzeOneProfileOnce(component, allOptions = {}) {
  const first = analyzeStatesOnce(component, allOptions);
  const placement = placed(component, first, allOptions);
  if (placement.conflict) return { ...first, status: 'violated', findings: [...first.findings, placement.conflict] };
  if (placement.unknown) return { ...first, status: 'unknown', unknowns: [...first.unknowns, placement.unknown], findings: first.findings.filter(f => /^[EW]_CONTRACT_/.test(f.code)) };
  if (placement.options) allOptions = placement.options;
  const result = placement.options ? analyzeStatesOnce(component, allOptions) : first;
  if (placement.host) result.host = placement.host;
  if (placement.host) result.coverage.assumptions = [...result.coverage.assumptions, `the component is placed as its host says: ${placement.host.mode === 'fit' ? 'content-sized in a flex row' : 'filling a block'}${placement.host.min !== undefined ? ` ${placement.host.min}px to ${placement.host.max}px wide (in place of the viewport)` : ''}`];
  // textResize (with defaultFontSize and measured fonts): the component analysed again with the default font size
  // doubled (rem, em, % and keyword font sizes follow it); what breaks only then is E_A11Y_TEXT_RESIZE.
  if (allOptions.textResize && allOptions.defaultFontSize && allOptions.textMetrics) {
    const doubled = analyzeStatesOnce(component, { ...allOptions, defaultFontSize: allOptions.defaultFontSize * 2 });
    const before = new Set(result.findings.map(f => `${f.code}\u0000${f.box}`));
    for (const f of doubled.findings) {
      if (!resizeCodes.has(f.code) || before.has(`${f.code}\u0000${f.box}`) || result.findings.some(g => g.code === 'E_A11Y_TEXT_RESIZE' && g.box === f.box)) continue;
      result.findings.push({ ...f, code: 'E_A11Y_TEXT_RESIZE', severity: 'error', resized: f.code, message: `at 200% text size (a ${allOptions.defaultFontSize * 2}px default font size) ${f.message}` });
    }
    if (doubled.status === 'violated' && result.status === 'verified') result.status = 'violated';
    result.coverage.assumptions = [...result.coverage.assumptions, `text resized to 200% (a ${allOptions.defaultFontSize * 2}px default font size) analysed too (SC 1.4.4)`];
  }
  return result;
}

// The markup is the adapter's expansion, not the DOM the framework renders (its text nodes, comments and anchors
// differ): analyzeHTML is told so (expandedMarkup), and no text in it is taken as one text node.
// The options of a reading without block sizing: the viewport keeps its widths only.
const inlineOnly = ({ viewport: { height, ...viewport }, block, hostBlockInset, ...options }) => ({ ...options, viewport });
function analyzeStatesOnce({ states, css, unknowns = [], assumptions = [], scope, childChoices = {} }, allOptions = {}) {
  let { pageCSS = '', laterCSS = '', page: wrap = page, name = 'Component', assumeText, textMetrics, fonts = {}, textResize, file: _file, compose: _compose, host: _host, summaries = {}, slotHeights = false, intrinsic, ...options } = allOptions;
  // intrinsic: the markup in a min-content (or max-content) column of an inline grid, with no children passed, for its
  // summary's widths. (A block-level body is as wide as the viewport; an inline-grid one is as wide as its column.)
  if (intrinsic) pageCSS = `${pageCSS}\nhtml>body{display:inline-grid!important;grid-template-columns:${intrinsic === 'max-content' ? 'max-content' : 'min-content'}!important}`;
  // (file and compose: the component's path and whether to expand the child components it imports, which adapters
  // read; not layout options.)
  // unmeasured: text boxes (markers the analysis laid out as text) left at the assumed size; null until fonts were reported.
  let assumedTexts = 0, measuredTexts = 0, unmeasured = null;
  // The font files given to the lint are known to be there (the font-family fallback rule does not report them).
  const knownFonts = Object.keys(fonts).length ? { knownFonts: Object.keys(fonts) } : {};
  // A component's CSS (CSS-in-JS, scoped styles) was not written to the core's shorthand rule
  // (docs/css-shorthands.md): a shorthand conflict in it is a warning, unless the caller asks for the rule.
  options = { ...options, shorthandConflicts: options.shorthandConflicts ?? 'warning' };
  const unbounded = new Map(), unmeasurable = new Map();
  // The component's own CSS starts on its own line after the page CSS, so the scope check and the selector usage can
  // tell the component's selectors from the page's.
  // (Without a scope the component's CSS goes on the page CSS's last line, as it always has: the lines callers relocate.)
  // laterCSS: CSS of the page loaded after the component's (a module evaluated after this one), on lines after it: what
  // it decides against the component's rules, it decides as the browser does, by its place. (Only with a scope, which
  // tells the component's lines from the page's.)
  const later = scope && laterCSS ? `\n${laterCSS}` : '';
  const allCSS = (scope ? `${pageCSS}\n${css}` : pageCSS + css) + later;
  const pageLines = pageCSS.split('\n'), lastLine = later ? pageLines.length + css.split('\n').length : null;
  // The page's CSS is not the component's: its selectors that match nothing in the component (button, input, select,
  // textarea { font: inherit }, for the controls this component does not have) are not the component's unused selectors.
  // A rule on the line the two share (no scope, a page CSS with no final newline) is the page's when only its text has it.
  const inPage = w => (lastLine !== null && w.line > lastLine) || w.line < pageLines.length || (w.line === pageLines.length && (scope || (pageLines.at(-1).includes(w.selector) && !css.split('\n')[0].includes(w.selector))));
  const ownSelectors = selectors => ({ ...selectors, warnings: (selectors.warnings ?? []).filter(w => !(/^W_CSS_SELECTOR_/.test(w.code) && (w.file ?? '<css>') === '<css>' && inPage(w))) });
  const scopeOption = scope ? { mode: scope.mode, ...(scope.ancestors ? { ancestors: scope.ancestors } : {}), ...(scope.owned ? { owned: scope.owned } : {}), ...(scope.escapes?.some(e => e.unscoped) ? { reaching: scope.escapes.flatMap(e => e.unscoped ? [e.unscoped] : []) } : {}), firstLine: pageCSS.split('\n').length + 1, ...(lastLine !== null ? { lastLine } : {}), ...(scope.sheets ? { sheets: scope.sheets.map(s => ({ mode: s.mode, from: s.from + pageCSS.split('\n').length, to: s.to + pageCSS.split('\n').length })) } : {}) } : null;
  // The markup each state was analysed as (text runs wrapped, markers added): box paths are counted in it.
  const analyzed = new Map();
  // A child component with a summary (ADR-0031): its tag stands as a box the parent gives a width, checked against the
  // summary (checkChildren), and the adapter's Unknown for not reading it is dropped. Child roots the parent styles
  // through classes on the tag (root-class, Vue) are not: the summary was made without those styles.
  const summarized = name => Object.hasOwn(summaries, name);
  unknowns = unknowns.filter(u => !(u.child && summarized(u.child)));
  const used = new Map(), usedAssumptions = new Set();
  // The markup a parent passes as a summarized child's children (<!--isle-children:ID-->…<!--/isle-children:ID--> after
  // its boundary) is taken out of the parent's layout and checked at the width of the child's slot (ADR-0031 stage 3):
  // as a component of its own, placed in a host of any width up to the viewport's, in the parent's CSS.
  const contents = new Map();
  const contentSummary = (child, content, max, name = 'children') => {
    // The children inherit what the slot's ancestors in the child give (its summary's slots[].inherits): the body they are
    // analysed in is given those values first, ahead of the page's CSS. (Values the engine keeps as its own markers, and
    // lang, are not CSS: where they differ, checkChildren finds the difference and the children are Unknown.)
    const { inherits, custom } = summaries[child]?.slots?.find(s => s.name === name) ?? summaries[child]?.slots?.[0] ?? {};
    const given = [...Object.entries(inherits ?? {}).filter(([p, v]) => p !== 'lang' && typeof v === 'string' && !/^(?:ua-default|ua|white-space)$/.test(v) && !/^[[{$]/.test(v)),
      ...Object.entries(custom ?? {}).filter(([, v]) => v !== false).map(([p, v]) => [p, v ?? 'initial'])];
    const key = JSON.stringify([child, content, max, given, name]);
    if (contents.has(key)) return contents.get(key);
    const { uas: _uas, textResize: _resize, viewport: _viewport, slotHeights: _slotHeights, ...rest } = allOptions;
    const context = given.length ? `html>body{${given.map(([p, v]) => `${p}:${v} !important`).join(';')}}` : '';
    // The parent's box contracts are for its markup: those that match nothing in the children passed are left out.
    const unmatched = /Layout contract does not match a box: (.+)$/;
    const analyse = more => {
      let boxes = rest.boxes;
      for (;;) {
        const result = analyzeStates({ states: [{ html: content, choices: {} }], css, scope }, { ...rest, ...more, ...(boxes ? { boxes } : {}), pageCSS: context + pageCSS, name: `${child}-children`, host: { min: 0, max } });
        const missing = result.states.flatMap(s => s.report?.diagnostics ?? []).map(d => unmatched.exec(d.message ?? '')?.[1]).find(key => key && boxes && key in boxes);
        if (!missing) return result;
        const { [missing]: _gone, ...left } = boxes;
        boxes = left;
      }
    };
    const result = analyse({});
    // (A summary's reasons carry the source line of their box: the parent's lines, where the markup was written.)
    const lined = (s, rows) => rows?.map(d => { const line = Number.isInteger(d.line) ? d.line : lineAt(s.analysedHtml ?? s.html, d.path); return Number.isInteger(line) ? { ...d, line } : d; });
    for (const s of result.states) if (s.report) s.report = { ...s.report, diagnostics: lined(s, s.report.diagnostics) ?? [], ...(s.report.checks ? { checks: lined(s, s.report.checks) } : {}) };
    // With a viewport height, the children's heights too (the slot's child is as tall as they make it).
    const blocks = allOptions.viewport?.height ? analyse({ viewport: { min: 0, max, height: allOptions.viewport.height } }) : null;
    const summary = inferSummary(result, { component: `${child} children`, file: _file ?? '', css: allCSS, ...(blocks ? { blocks } : {}) });
    contents.set(key, summary);
    return summary;
  };
  // ADR-0031 stage 5: the rules that may style a child's elements otherwise than where its summary was made: of this
  // component's CSS, those its summary was not analysed with (any subject), and those it was (by the element's
  // ancestors or siblings only). For the children passed (analysed with this component's CSS): those that reach them
  // through the child's markup, and the child's rules that are not this component's. Without the child's rules
  // (markup.rules), any may.
  // (scope.reach: a scoped stylesheet (Svelte's) styles only this component's elements, but for the rules it gives,
  // which reach past it (:global): those with the page's are the rules that may reach another component's elements.)
  const reachCSS = typeof scope?.reach === 'string' ? `${pageCSS}\n${scope.reach}` : allCSS;
  const reach = summary => summary.markup?.elements ? reachingRules(reachCSS, summary.markup.elements, { shared: (summary.markup.rules ?? []).map(r => r.key) }) : [];
  const contentReach = (summary, content) => {
    const elements = content.markup?.elements ?? [];
    if (!elements.length) return [];
    if (!summary.markup?.rules) return ['(the rules of the child, which its summary does not list)'];
    const own = new Set(cssRules(allCSS).map(r => r.key));
    const reaching = summary.markup.reaching ? new Set(summary.markup.reaching) : null;
    return [...new Set([...reachingRules(reachCSS, elements, { contextualOnly: true }), ...reachingRules(summary.markup.rules.filter(r => !own.has(r.key) && (!reaching || reaching.has(r.key))), elements)])];
  };
  const results = states.map(state => {
    let html = state.html, boxes = options.boxes, rootClass = null, texts = {};
    const passed = new Map(), slots = [];
    // (A child may be given markup for several slots, one block each, by name: <!--isle-children:K slot=NAME-->.)
    // (Each block ends at the closing marker of its own id: a block may hold another child's blocks, whose markers come
    // first. The content keeps them; it is analysed as markup of its own.)
    {
      const boundary = /<!--isle-boundary:component (\S+)([^>]*)-->(?=<!--isle-children:)/g, opening = /<!--isle-children:(\w+)(?: slot=([\w.$-]+))?-->/y;
      let out = '', from = 0;
      for (let m; (m = boundary.exec(html));) {
        if (!summarized(m[1]) || / (?:root-class=|unsummarized\b)/.test(m[2])) continue;
        const found = [];
        let at = boundary.lastIndex;
        for (;;) {
          opening.lastIndex = at;
          const open = opening.exec(html);
          if (!open) break;
          const close = `<!--/isle-children:${open[1]}-->`, end = html.indexOf(close, opening.lastIndex);
          if (end < 0) { found.length = 0; break; }
          found.push([open[1], { name: open[2] ?? 'children', content: html.slice(opening.lastIndex, end) }]);
          at = end + close.length;
        }
        if (!found.length) continue;
        for (const [id, block] of found) passed.set(id, block);
        out += `${html.slice(from, m.index)}${m[0]}<!--isle-passed:${found.map(([id]) => id).join(',')}-->`;
        from = boundary.lastIndex = at;
      }
      html = out + html.slice(from);
    }
    // {children} (ADR-0031 stage 3): a box with no size, as a child's placeholder; checkSlots reads it.
    // (A named slot, as Vue's <slot name> and Svelte's snippets: its name is the summary's slots[].name.)
    html = html.replace(/<!--isle-boundary:slot ([\w.$-]+)([^>]*)-->/g, (whole, name, rest) => {
      // (With no children passed, nothing is there: a placeholder box would be an item of a flex or grid container, with its gap.)
      if (intrinsic) return '<!--isle-boundary:children-->';
      const line = / line=(\d+)/.exec(rest)?.[1], slot = slotPlaceholder(slots.length, line ? Number(line) : undefined, { height: slotHeights, name });
      slots.push(slot);
      // (The boundary stays: the scope check reads it, a selector that reaches {children} styles the caller's elements.)
      return `${slot.html}<!--isle-boundary:children-->`;
    });
    // (The page's CSS could match the added spans as much as the component's.)
    if (wrapsSafely(allCSS)) html = wrapTextRuns(html).html;
    if (assumeText) {
      const marked = markText(html);
      html = marked.html; rootClass = marked.root; texts = marked.texts; assumedTexts = Math.max(assumedTexts, marked.count);
      const lineHeight = typeof assumeText === 'object' && assumeText.lineHeight ? assumeText.lineHeight : 24;
      boxes = { ...Object.fromEntries(Array.from({ length: marked.count }, (_, i) => [`.__text${i}`, { minInlineSize: 0, intrinsicBlockSize: lineHeight }])), ...(options.boxes ?? {}) };
    }
    for (const slot of slots) boxes = { ...(boxes ?? {}), ...slot.boxes };
    const children = [];
    html = html.replace(/<!--isle-boundary:component (\S+)([^>]*)-->(?:<!--isle-passed:([\w,]+)-->)?/g, (whole, child, rest, ids) => {
      if (!summarized(child) || / (?:root-class=|unsummarized\b)/.test(rest)) return whole;
      // given: the markup passed to each slot by its name. (The heights take one content: blockProfile is null for a
      // child with more than one slot.)
      const given = ids ? Object.fromEntries(ids.split(',').map(id => [passed.get(id).name, passed.get(id).content])) : null, first = given && Object.entries(given)[0];
      const line = / line=(\d+)/.exec(rest)?.[1], content = first && options.viewport?.height ? contentSummary(child, first[1], Math.ceil(options.viewport.max), first[0]) : undefined,
        placement = options.viewport ? childPlacement(summaries[child], Object.entries(given ?? {}).map(([name, html]) => contentSummary(child, html, Math.ceil(options.viewport.max), name))) : null, heights = options.viewport?.height ? blockProfile(summaries[child], { content }) : null, slot = childPlaceholder(child, children.length, line ? Number(line) : undefined, { heights, widths: contentWidths(summaries[child], { content: given ? true : undefined }), placement });
      children.push({ name: child, summary: summaries[child], slot, ...(heights ? { heights } : {}), ...(given ? { contents: given } : {}) });
      boxes = { ...(boxes ?? {}), ...slot.boxes };
      // (The boundary stays beside the box: the selector checks read it, the child renders elements a selector of the
      // parent can reach.)
      return `${slot.html}<!--isle-boundary:component ${child}${rest.replace(/ line=\d+/, '')}-->`;
    });
    // An analysis that throws (an input the core rejects outright) is that state's Unknown, never a crash of the run.
    let report;
    // With font files (textMetrics), the assumed texts whose computed font is one of them are measured instead: a
    // first pass reports each text's font, a second analyses with the measured contracts.
    if (assumeText && textMetrics && boxes) {
      // (A pass can stop at the first text it cannot size, before the next is styled: passes repeat while they find
      // new texts to measure.)
      for (let pass = 0; pass < 6; pass++) try {
        const first = analyzeHTMLIn(wrap(html, { rootClass }), { name, ...options, ...knownFonts, boxes, css: allCSS, reportTextFonts: true, $textFontsOnly: true, expandedMarkup: true });
        // The markers that became text boxes (a marked inline run laid out as a grid or flex container is not one).
        // Dynamic text ('…', the adapters' rendering of {expression}) kept on one line (nowrap or lines: 1) with no
        // length bound (max-length) and no truncation (ellipsis): a long value runs past its box.
        for (const facts of first.textFonts ?? []) if (facts && !facts.varied && !facts.placeholder && String(facts.text).includes('…') && facts.maxLength === undefined
          && (['nowrap', 'pre'].includes(facts.whiteSpace) || facts.oneLine) && !(facts.textOverflow === 'ellipsis' && ['hidden', 'clip'].includes(facts.overflowX)))
          unbounded.set(facts.path, { code: 'W_TEXT_DYNAMIC_UNBOUNDED', box: facts.label, path: facts.path, severity: 'warning', message: `${facts.label} shows dynamic text on one line (white-space: ${facts.whiteSpace}${facts.oneLine ? ', lines: 1' : ''}) with no length bound: a long value runs past the box, and its width is not checked. Bound it (max-length in data-veriss), truncate it (overflow: hidden; text-overflow: ellipsis) or let it wrap`, states: [state.choices], html: state.html });
        var textLeaves = new Set((first.textFonts ?? []).filter(facts => !facts.placeholder).flatMap(facts => (facts.classes ?? []).filter(c => /^__text\d+$/.test(c))));
        const measured = {};
        for (const facts of first.textFonts ?? []) {
          if (facts.placeholder) {
            const ph = (facts.classes ?? []).find(c => /^__ph\d+$/.test(c)), measured_ = ph ? measuredContract({ ...facts, placeholder: undefined }, textMetrics, fonts, options.defaultFontSize) : null;
            if (measured_?.minInlineSize !== undefined) measured[`.${ph}`] = { placeholderInlineSize: Math.ceil(Number(measured_.minInlineSize) * 1e6 - 1e-9) / 1e6 };
            continue;
          }
          const marker = (facts.classes ?? []).find(c => /^__text\d+$/.test(c));
          let contract = marker && !options.boxes?.[`.${marker}`] ? measuredContract(facts, textMetrics, fonts, options.defaultFontSize) : null;
          if (contract && keptWhiteSpace(texts[marker] ?? '', facts.whiteSpace)) contract = { unmeasurable: `its white-space: ${facts.whiteSpace} keeps line breaks or runs of white space that the measurement does not` };
          if (contract?.unmeasurable) { unmeasurable.set(facts.label.replace(/\.__(?:text|anon)\d+/g, ''), contract.unmeasurable); contract = null; }
          if (contract) measured[`.${marker}`] = contract;
          // Not measurable (no font file for its family, or the UA control font): still one assumed line, but of its own
          // computed line height when that is known, not the default.
          else if (marker && !options.boxes?.[`.${marker}`]) {
            const size = /^(\d+(?:\.\d+)?)px$/.exec(String(facts.size))?.[1], lh = String(facts.lineHeight ?? '');
            const line = /^\d+(?:\.\d+)?px$/.test(lh) ? Number(lh.slice(0, -2)) : /^\d+(?:\.\d+)?$/.test(lh) && size ? Number(lh) * Number(size) : null;
            if (line && Number.isFinite(line) && boxes[`.${marker}`]?.intrinsicBlockSize !== Math.round(line * 64) / 64) measured[`.${marker}`] = { minInlineSize: 0, intrinsicBlockSize: Math.round(line * 64) / 64 };
          }
        }
        const fresh = Object.keys(measured).filter(key => JSON.stringify(boxes[key]) !== JSON.stringify(measured[key]));
        boxes = { ...boxes, ...measured };
        measuredTexts = Math.max(measuredTexts, Object.keys(boxes).filter(key => boxes[key]?.font || boxes[key]?.placeholderInlineSize !== undefined).length);
        if (!fresh.length) { unmeasured = Math.max(unmeasured ?? 0, [...textLeaves].filter(m => !boxes[`.${m}`]?.font).length); break; }
      } catch { break; /* the final analysis below reports the failure */ }
    }
    // One reading of the state's markup: the analysis, its selectors, its slots and its children against their summaries.
    const read = analysis => {
      let report;
      try { report = analyzeHTMLIn(wrap(html, { rootClass }), { name, ...analysis, expandedMarkup: true, ...knownFonts, ...(boxes ? { boxes } : {}), css: allCSS, ...(scopeOption ? { scope: scopeOption } : {}) }); }
      catch (error) { report = { status: 'unknown', diagnostics: [{ code: 'U_ADAPTER_ANALYSIS', severity: 'unknown', message: `the analysis of this state failed: ${error.message}` }], sizes: [] }; }
      // The markup passed to a child with a summary is the parent's (ADR-0031), analysed apart at the child's slot width:
      // the parent's selector checks (unused, relations, scope) read it in place, inside the child's box, with the child's
      // own elements unseen behind its boundary. (A second analysis of the state for its selectors only.)
      if (report.selectors && children.some(c => c.contents)) {
        let grafted = html;
        for (const c of children) if (c.contents) grafted = grafted.replace(c.slot.html, c.slot.html.replace(/>[^<]*<\/veriss-child>$/, `>${Object.values(c.contents).join('')}</veriss-child>`));
        try {
          const seen = analyzeHTMLIn(wrap(grafted, { rootClass }), { name, ...analysis, expandedMarkup: true, ...knownFonts, ...(boxes ? { boxes } : {}), css: allCSS, ...(scopeOption ? { scope: scopeOption } : {}) });
          if (seen.selectors) report = { ...report, selectors: seen.selectors };
        } catch { /* the selector checks of the state stay as they were */ }
      }
      if (report.selectors) report = { ...report, selectors: ownSelectors(report.selectors) };
      if (slots.length && report.sizes) report = checkSlots(report, slots.map(slot => slot.find(report)));
      if (children.length && report.sizes) {
        const max = Number(report.scope?.viewport?.maxExact);
        const checked = children.map(c => {
          const contents = c.contents ? Object.fromEntries(Object.entries(c.contents).map(([name, html]) => [name, contentSummary(c.name, html, Number.isFinite(max) ? Math.ceil(max) : 0, name)])) : null;
          return { name: c.name, summary: c.summary, ...(c.heights ? { heights: c.heights } : {}), ...c.slot.find(report), reach: reach(c.summary),
            ...(contents ? { contents, contentReach: [...new Set(Object.values(contents).flatMap(content => contentReach(c.summary, content)))] } : {}) };
        });
        // (The children's elements and those of the markup passed to them are not in this layout, which has their
        // placeholders: a summary made from it lists them too, as a rule of an ancestor may reach them.)
        // (Each keeps the rules it was analysed with, analysedWith: such a rule reaches it again only by its ancestors.)
        const analysedWith = summary => (summary.markup?.rules ?? []).map(r => r.key);
        const childElements = checked.flatMap(c => [c.summary, ...Object.values(c.contents ?? {})].flatMap(s => {
          const keys = analysedWith(s);
          return (s.markup?.elements ?? []).map(e => ({ ...e, analysedWith: [...new Set([...(e.analysedWith ?? []), ...keys])].sort() }));
        }));
        report = { ...checkChildren(report, checked), childElements };
      }
      return report;
    };
    report = read(options);
    // A child's summary without heights (or the children a slot holds) gives only widths (ADR-0031): where the block sizing needs
    // one, the layout stops. The state is read again without block sizing for its inline axis, and the block axis stays
    // Unknown; not where the inline axis may follow heights (heightDependent), which the reading without them cannot see.
    const stopped = options.viewport?.height && !report.sizes?.length ? report.diagnostics.filter(d => d.axis === 'block' && ['U_LAYOUT_CHILD_SIZE', 'U_LAYOUT_SLOT_SIZE'].includes(d.code)) : [];
    if (stopped.length) {
      const why = heightDependent(allCSS, html, options);
      if (why) report = { ...report, diagnostics: report.diagnostics.map(d => stopped.includes(d) ? { ...d, message: `${d.message}; its widths are not read apart from the heights either: ${why}` } : d) };
      else {
        report = withBlockAxisUnknown(read(inlineOnly(options)), stopped);
      }
    }
    if (children.length && report.dependencies) {
      for (const d of report.dependencies) used.set(d.fingerprint, d);
      for (const c of children) for (const a of c.summary.assumptions ?? []) usedAssumptions.add(`<${c.name}> (by its summary): ${a}`);
    }
    report = namedMarkers(report, html, name, rootClass);
    analyzed.set(state, wrap(html, { rootClass }));
    // (analysedHtml: the component's markup as analysed, where box paths are counted, when it differs from html.)
    return { choices: state.choices, html: state.html, report, ...(html !== state.html ? { analysedHtml: html } : {}), ...(state.alike ? { alike: state.alike } : {}) };
  });
  if (measuredTexts) assumptions = [...assumptions, `${measuredTexts} text box(es) measured with the given font files (${Object.keys(fonts).join(', ')}): their widths and line breaks are derived, not assumed`];
  const assumedLeft = unmeasured ?? assumedTexts - measuredTexts;
  if (assumedLeft > 0) assumptions = [...assumptions, `${assumedLeft} text box(es) sized by assumption (one line, no minimum width): text overflow is not checked`];
  if (options.defaultColors) assumptions = [...assumptions, 'the user-agent default colors (canvastext black on a white canvas, links #0000ee, or #551a8b once visited) under the light preference, where the page declares no dark color-scheme; a user\'s own default colors and forced colors are not checked'];
  if (options.trustImageAttributes) assumptions = [...assumptions, 'an img\'s width/height attributes are its file\'s size where the images option does not give it (the layout before the file loads); a file of another ratio changes its height when it loads'];
  if (options.defaultFontSize) assumptions = [...assumptions, `rem (and a root font-size in %, em or medium) resolved at a ${options.defaultFontSize}px browser default font size; other user settings are not checked`];
  const statuses = results.map(r => r.report.status);
  // Verified only when every state is verified and the adapter itself met nothing unknown.
  const status = statuses.includes('violated') ? 'violated' : unknowns.length || statuses.includes('unknown') || !results.length ? 'unknown' : 'verified';
  // Every error and warning of every state, grouped by code and box, with the states (choices) it holds in.
  const grouped = new Map();
  for (const r of results) for (const d of [...r.report.diagnostics.filter(d => d.severity !== 'unknown'), ...(r.report.obligations ?? []), ...(r.report.layoutWarnings ?? []), ...(r.report.accessibility?.warnings ?? []), ...(r.report.integrity?.warnings ?? [])]) {
    const key = `${d.code}\u0000${d.box ?? ''}`;
    if (!grouped.has(key)) grouped.set(key, { code: d.code, box: d.box, path: d.path, severity: d.severity, message: d.message, rule: d.rule, css: d.css, ...(d.related ? { related: d.related } : {}), ...(d.layout ? { layout: d.layout } : {}), ...(d.fix ? { fix: d.fix } : {}), ...(d.atRoot ? { atRoot: true } : {}), ...(d.child || d.slot ? { ...(d.child ? { child: d.child } : {}), ...(d.slot ? { slot: d.slot, size: d.size } : {}), ...(d.via ? { via: d.via } : {}), ...(d.witness ? { witness: d.witness } : {}), ...(d.range ? { range: d.range } : {}), ...(Number.isInteger(d.line) ? { line: d.line } : {}) } : {}), states: [], html: r.html });
    const entry = grouped.get(key);
    if (!entry.states.includes(r.choices)) entry.states.push(r.choices);
  }
  // An @veriss rule is unmatched only where no state has an element it selects.
  for (const [key, entry] of grouped) if (entry.code === 'W_CONTRACT_UNMATCHED' && entry.states.length < results.length) grouped.delete(key);
  for (const u of unbounded.values()) if (!grouped.has(`${u.code}\u0000${u.box}`)) grouped.set(`${u.code}\u0000${u.box}`, u);
  // The HTML parser's restructurings of each state's markup as written (checklist F27, J1, J2): the analysis reads the
  // markup after it was parsed and serialized again (the text markers), which no longer shows them. A DOM built by
  // script (React, Vue) keeps the written structure, so the server-rendered page and the hydrated one differ.
  for (const r of results) {
    // The adapters' templates render through the DOM API (React, Vue; Svelte's compiler rejects these nestings), so a
    // paragraph holding flow content is the content-model error, not the parser's restructuring.
    let found; try { found = htmlRestructurings(wrap(r.html), name, { dom: true }); } catch { continue; }
    for (const w of found) {
      const key = `${w.code}\u0000${w.box}`;
      if (!grouped.has(key)) grouped.set(key, { ...w, states: [], html: r.html });
      if (!grouped.get(key).states.includes(r.choices)) grouped.get(key).states.push(r.choices);
    }
  }
  // Component scope findings. E_SCOPE_OUTSIDE holds when no state closes the relation (a class a state toggles may);
  // E_SCOPE_REACHES when any state renders another component's content where the selector reaches. The escapes
  // (:global, :deep, :slotted) the adapter found are E_SCOPE_ESCAPE.
  if (scope) {
    const per = results.map(r => (r.report.selectors?.warnings ?? []).filter(w => /^E_SCOPE_/.test(w.code)));
    const keyOf = w => `${w.code}\u0000${w.selector}\u0000${w.line}`;
    const seen = new Map();
    results.forEach((r, i) => { for (const w of per[i]) { if (!seen.has(keyOf(w))) seen.set(keyOf(w), { w, states: [], html: r.html }); seen.get(keyOf(w)).states.push(r.choices); } });
    for (const { w, states: held, html } of seen.values()) {
      if (w.code === 'E_SCOPE_OUTSIDE' && held.length < results.length) continue;
      grouped.set(`${w.code}\u0000${w.selector}`, { code: w.code, box: w.selector, severity: 'error', message: w.message, rule: 'component-scope', states: held, html, selector: w.selector });
    }
    for (const e of scope.escapes ?? []) grouped.set(`E_SCOPE_ESCAPE\u0000${e.selector}`, { code: 'E_SCOPE_ESCAPE', box: e.selector, severity: 'error', rule: 'component-scope', selector: e.selector, states: results.map(r => r.choices),
      message: e.message ?? `${e.selector} uses ${e.kind}, which reaches outside the component's own elements (the page, a parent or a child component): style those elements in the component that renders them, and pass context in as a custom property or a prop` });
  }
  // Checklist F8: a size transitioned between a keyword (auto, none, …) in one state and a length in another (a class
  // toggle) does not interpolate: the box jumps between the states.
  {
    const keyword = v => /^(?:auto|none|fit-content|max-content|min-content|stretch)$/.test(String(v));
    const byPath = new Map();
    for (const r of results) for (const t of r.report.transitionSizes ?? []) { if (!byPath.has(t.path)) byPath.set(t.path, []); byPath.get(t.path).push({ t, r }); }
    for (const [path, list] of byPath) for (const key of new Set(list.flatMap(x => x.t.properties))) {
      const kw = list.find(x => keyword(x.t.values[key])), len = list.find(x => x.t.values[key] !== undefined && !keyword(x.t.values[key]));
      if (!kw || !len) continue;
      // (Already reported by a state's own analysis — a class toggle the stylesheet names: it holds between these states.)
      const existing = grouped.get(`W_CSS_TRANSITION_AUTO\u0000${kw.t.box}`);
      if (existing) { for (const c of [kw.r.choices, len.r.choices]) if (!existing.states.includes(c)) existing.states.push(c); continue; }
      grouped.set(`W_CSS_TRANSITION_AUTO\u0000${kw.t.box}`, { code: 'W_CSS_TRANSITION_AUTO', box: kw.t.box, path, severity: 'warning', rule: 'transition', states: [kw.r.choices, len.r.choices], html: kw.r.html, property: key,
        message: `${kw.t.box} transitions ${key} between ${kw.t.values[key]} and ${len.t.values[key]} (between its states), but a keyword size does not interpolate: the box jumps instead of animating (only Chromium animates it, with interpolate-size: allow-keywords). Animate a length (max-height, or grid-template-rows: 0fr → 1fr)` });
    }
  }
  // Checklist E1: a state change that makes the page overflow the viewport (or fit it again) shows or hides a classic
  // scrollbar, which narrows the page and shifts everything in it, unless html keeps the gutter (scrollbar-gutter: stable,
  // overflow-y: scroll). Overlay-scrollbar platforms do not shift.
  {
    const scrolls = results.map(r => r.report.pageScroll).filter(Boolean);
    const fitting = results.filter(r => r.report.pageScroll?.fits), overflowing = results.filter(r => r.report.pageScroll?.overflows);
    if (results.length > 1 && fitting.length && overflowing.length && !scrolls.every(s => s.stable) && (fitting.some(r => !overflowing.includes(r)) || overflowing.some(r => !fitting.includes(r))))
      grouped.set('W_LAYOUT_SCROLLBAR_SHIFT\u0000html', { code: 'W_LAYOUT_SCROLLBAR_SHIFT', box: 'html', severity: 'warning', rule: 'layout-shift', states: [...new Set([...fitting, ...overflowing])].map(r => r.choices), html: overflowing[0].html,
        message: `the page fits the viewport in some states and overflows it in others: on platforms with classic scrollbars, switching between them shows or hides the page scrollbar, which narrows the page and shifts its content. Keep the gutter with html { scrollbar-gutter: stable }` });
  }
  // Texts the given font files could not measure: their size is only assumed, so what depends on it is not checked.
  for (const [label, reason] of unmeasurable) { const message = `${label}: ${reason}; its text is only assumed to fit, so its overflow is not checked`; if (!unknowns.some(u => u.message === message)) unknowns.push({ code: 'U_TEXT_NOT_MEASURED', message }); }
  // noshift contracts (data-veriss) the component declares on its own elements, compared between its states.
  let finalStatus = [...grouped.values()].some(f => /^E_SCOPE_/.test(f.code)) ? 'violated' : unmeasurable.size && status === 'verified' ? 'unknown' : status, allUnknowns = unknowns;
  // (Only a cheap test of whether any state may hold a contract: the attribute is read by noShift, as the grammar reads it.)
  if (results.some(r => /data-veriss=|contract=noshift\b/i.test(r.html))) {
    const shift = noShift(results.map((r, i) => ({ ...r, analyzed: analyzed.get(states[i]) })), { wrap, name, viewport: options.viewport, owners: childChoices });
    for (const f of shift.findings) grouped.set(`${f.code}\u0000${f.box}`, f);
    if (shift.findings.length) finalStatus = 'violated';
    else if (shift.unknowns.length && finalStatus === 'verified') finalStatus = 'unknown';
    allUnknowns = [...unknowns, ...shift.unknowns];
  }
  // An attribute veriss no longer reads, on a child component's tag the boundary replaced: an error, as on an element.
  for (const r of results) for (const m of r.html.matchAll(/<!--isle-boundary:component (\S+)[^>]*? retired=([\w,-]+)(?: [^>]*)?-->/g)) for (const attribute of m[2].split(',')) {
    const key = `E_CONTRACT_SYNTAX\u0000<${m[1]}> ${attribute}`;
    if (grouped.has(key)) continue;
    grouped.set(key, { code: 'E_CONTRACT_SYNTAX', severity: 'error', box: `<${m[1]}>`, rule: 'authored-contract', states: results.map(x => x.choices), message: `<${m[1]}>: ${retiredMessage(attribute)}` });
    finalStatus = 'violated';
  }
  // (analyzedCSS: all the CSS the states were analysed with, which a summary made from this keeps the rules of.)
  const out = { status: finalStatus, analyzedCSS: allCSS, ...(typeof scope?.reach === 'string' ? { reachCSS: `${pageCSS}\n${scope.reach}` } : {}), ...(slotHeights ? { slotHeights: true } : {}), states: results, unknowns: allUnknowns, coverage: { states: states.length, assumptions: [...assumptions, ...usedAssumptions] }, findings: [...grouped.values()], ...(used.size ? { dependencies: [...used.values()] } : {}) };
  if (options.selectors) {
    // A selector is unused only when it is unused in every state; a row's count is its largest over the states.
    // The code may differ by state (no .item at 0 items: unmatched; with items: a broken relation); the explanation
    // kept is the most specific one, a relation over an unmatched.
    const keyOf = w => `${w.selector}\u0000${w.line}`;
    const everywhere = results.map(r => new Set(r.report.selectors?.warnings.map(keyOf) ?? []));
    const best = new Map();
    for (const w of results.flatMap(r => r.report.selectors?.warnings ?? []).filter(w => !/^E_SCOPE_/.test(w.code))) if (!best.has(keyOf(w)) || (w.code === 'W_CSS_SELECTOR_RELATION' && best.get(keyOf(w)).code !== w.code)) best.set(keyOf(w), w);
    const warnings = [...best.values()].filter(w => everywhere.every(set => set.has(keyOf(w))));
    const rows = (results[0]?.report.selectors?.rows ?? []).map(row => ({ ...row, matched: Math.max(...results.map(r => r.report.selectors?.rows.find(x => x.selector === row.selector && x.line === row.line)?.matched ?? 0)) }));
    out.selectors = { rows, warnings };
  }
  return out;
}
/**
 * The result for a component its framework's compiler rejects: it does not build, so there are no states to analyse.
 * Each compile error is {code?, message, line, column (both 1-based), file? (an imported module's, when the error is
 * there)}; lint reports it as E_ADAPTER_COMPILE. An adapter returns this instead of throwing the parser's error.
 */
export const notCompiled = compileErrors => ({ status: 'violated', states: [], unknowns: [], coverage: { states: 0, assumptions: [] }, findings: [], compileErrors });

export { lint, formatText, recommended, strict } from './lint.mjs';
export { lowerNested, relocateSelectorWarnings, relocateFindings } from './nested.mjs';
export { readCssModules, isCssModule } from './css-modules.mjs';
export { reachingRules } from './reach.mjs';
export { summarizeGraph, createSourceStore, storeResolver, storedSummary } from './graph.mjs';
export { createAnalysisMemo, pruneAnalysisMemo } from './analysis-memo.mjs';
export { sliceModule, writtenNames } from './slice.mjs';
